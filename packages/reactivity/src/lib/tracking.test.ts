import { useModels } from '@aerogel/reactivity/composables/useModels';
import { config } from '@aerogel/reactivity/internals/config';
import { getTrackedModelsData } from '@aerogel/reactivity/internals/tracking';
import { reactiveModel } from '@aerogel/reactivity/lib/models';
import {
    clearTrackedModels,
    findTrackedModel,
    getTrackedModels,
    loadTrackedModels,
    loadTrackedSingletonModel,
    refreshTrackedModels,
    resetReactiveState,
    trackModels,
} from '@aerogel/reactivity/lib/tracking';
import Book from '@aerogel/reactivity/testing/stubs/models/Book';
import User from '@aerogel/reactivity/testing/stubs/models/User';
import { bootTestingSync } from '@aerogel/reactivity/testing/sync';
import TestingReactivityCache from '@aerogel/reactivity/testing/TestingReactivityCache';
import type { ModelConstructor } from 'soukai-bis';
import { describe, expect, it, vi } from 'vite-plus/test';

describe('Tracking helpers', () => {
    it('Loads tracked models on demand', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });
        trackModels(User);

        const trackedBeforeLoading = getTrackedModels(User);

        // Act
        await loadTrackedModels(User);

        // Assert
        expect(trackedBeforeLoading).toHaveLength(0);
        expect(getTrackedModels(User).map((user) => user.name)).toEqual(['Alice']);
    });

    it('Stops updating previous models after resetting', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });

        const previous = getTrackedModelsData(User);

        await loadTrackedModels(User);

        // Act
        resetReactiveState();

        await User.create({ name: 'Bob', age: 30 });

        // Assert
        expect(previous.modelsArray.value.map((user) => user.name)).toEqual(['Alice']);
    });

    it('Tracks models with a single depth', () => {
        // Arrange
        trackModels(User, { depth: 1 });

        // Act
        const trackWithOtherDepth = () => trackModels(User, { depth: 2 });

        // Assert
        expect(trackWithOtherDepth).toThrow('Model collection is already being tracked with a different depth');
    });

    it('Loads tracked models from all their containers', async () => {
        // Arrange
        const alice = await new User({ name: 'Alice', age: 23 }).save({ containerUrl: 'https://alice.example/users/' });
        const bob = await new User({ name: 'Bob', age: 30 }).save({ containerUrl: 'https://alice.example/people/' });

        await User.create({ name: 'Charlie', age: 40 });

        await bootTestingSync(User, {
            default: 'https://alice.example/users/',
            registered: ['https://alice.example/people/'],
        });

        // Act
        await loadTrackedModels(User);

        // Assert
        expect(getTrackedModels(User).map((user) => user.url)).toEqual([alice.url, bob.url]);
    });

    it('Loads tracked models from containers and model urls', async () => {
        // Arrange
        const alice = await new User({ name: 'Alice', age: 23 }).save({ containerUrl: 'https://alice.example/users/' });
        const bob = await new User({ name: 'Bob', age: 30 }).save({ containerUrl: 'https://alice.example/people/' });

        await User.create({ name: 'Charlie', age: 40 });

        await bootTestingSync(User, { default: 'https://alice.example/people/', instances: [alice.requireUrl()] });

        // Act
        await loadTrackedModels(User);

        // Assert
        expect(getTrackedModels(User).map((user) => user.url)).toEqual([alice.url, bob.url]);
    });

    it('Loads singleton models from their urls first', async () => {
        // Arrange
        await new User({ name: 'Alice', age: 23 }).save({ containerUrl: 'https://alice.example/users/' });

        const bob = await new User({ name: 'Bob', age: 30 }).save({ containerUrl: 'https://alice.example/people/' });

        await bootTestingSync(User, { default: 'https://alice.example/users/', instances: [bob.requireUrl()] });

        // Act
        const singleton = await loadTrackedSingletonModel(User);

        // Assert
        expect(singleton?.url).toEqual(bob.url);
    });

    it('Loads tracked models once', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });
        trackModels(User);

        // Act
        await Promise.all([loadTrackedModels(User), loadTrackedModels(User)]);
        await User.create({ name: 'Bob', age: 30 });
        await loadTrackedModels(User);

        // Assert
        expect(getTrackedModels(User).map((user) => user.name)).toEqual(['Alice', 'Bob']);
    });

    it('Skips refreshing models that have not been loaded', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });
        trackModels(User);

        // Act
        await refreshTrackedModels(User);

        // Assert
        expect(getTrackedModelsData(User).loaded.value).toBe(false);
        expect(getTrackedModels(User)).toHaveLength(0);
    });

    it('Refreshes models that failed loading or were cleared', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });
        vi.spyOn(User, 'all').mockRejectedValueOnce(new Error('Read failed'));

        await expect(loadTrackedModels(User)).rejects.toThrow('Read failed');

        // Act - Failed
        await refreshTrackedModels(User);

        // Assert
        expect(getTrackedModels(User).map((user) => user.name)).toEqual(['Alice']);

        // Act - Cleared
        clearTrackedModels();

        expect(getTrackedModels(User)).toHaveLength(0);

        await refreshTrackedModels(User);

        // Assert
        expect(getTrackedModels(User).map((user) => user.name)).toEqual(['Alice']);
    });

    it('Keeps loaded relations when refreshing models', async () => {
        // Arrange
        const reportError = vi.spyOn(config, 'reportError');
        const book = await Book.create({ title: 'Dune' });

        await book.relatedChapters.create({ name: 'Prologue' });
        await loadTrackedModels(Book);

        const trackedBook = getTrackedModels(Book)[0];
        const [chapter] = (await trackedBook?.loadRelation('chapters')) ?? [];

        await chapter?.setRelationModels('book', trackedBook!);

        // Act
        await refreshTrackedModels(Book);

        // Assert
        const refreshedBook = getTrackedModels(Book)[0];

        expect(refreshedBook).not.toBe(trackedBook);
        expect(refreshedBook?.chapters?.map((chapter) => chapter.name)).toEqual(['Prologue']);
        expect(refreshedBook?.chapters?.[0]?.book?.title).toEqual('Dune');
        expect(reportError).not.toHaveBeenCalled();
    });

    it('Keeps loaded relations of shared instances when refreshing models', async () => {
        // Arrange
        const book = await Book.create({ title: 'Dune' });
        const chapter = await book.relatedChapters.create({ name: 'Prologue' });

        await book.update({ featuredChapterUrl: chapter.requireUrl() });
        await loadTrackedModels(Book);

        const trackedBook = getTrackedModels(Book)[0];
        const [trackedChapter] = (await trackedBook?.loadRelation('chapters')) ?? [];
        const otherBook = await trackedChapter?.loadRelation('book');

        await trackedBook?.setRelationModels('featuredChapter', trackedChapter!);
        await otherBook?.loadRelation('chapters');

        // Act
        await refreshTrackedModels(Book);

        // Assert
        const refreshedBook = getTrackedModels(Book)[0];

        expect(refreshedBook?.featuredChapter).not.toBe(refreshedBook?.chapters?.[0]);
        expect(refreshedBook?.chapters?.[0]?.book?.chapters?.map((chapter) => chapter.name)).toEqual(['Prologue']);
        expect(refreshedBook?.featuredChapter?.book?.chapters?.map((chapter) => chapter.name)).toEqual(['Prologue']);
    });

    it('Keeps models created while refreshing models', async () => {
        // Arrange
        const book = await Book.create({ title: 'Dune' });

        await book.relatedChapters.create({ name: 'Prologue' });
        await loadTrackedModels(Book);
        await getTrackedModels(Book)[0]?.loadRelation('chapters');

        Book.on('relation-loaded', async () => {
            if (getTrackedModels(Book).length > 1) {
                return;
            }

            await Book.create({ title: 'Emma' });
        });

        // Act
        await refreshTrackedModels(Book);

        // Assert
        expect(getTrackedModels(Book).map((model) => model.title)).toEqual(['Dune', 'Emma']);
    });

    it('Removes models deleted while refreshing models', async () => {
        // Arrange
        const book = await Book.create({ title: 'Dune' });

        await Book.create({ title: 'Emma' });
        await book.relatedChapters.create({ name: 'Prologue' });
        await loadTrackedModels(Book);
        await getTrackedModels(Book)
            .find((model) => model.title === 'Dune')
            ?.loadRelation('chapters');

        Book.on('relation-loaded', async () => {
            await getTrackedModels(Book)
                .find((model) => model.title === 'Emma')
                ?.delete();
        });

        // Act
        await refreshTrackedModels(Book);

        // Assert
        expect(getTrackedModels(Book).map((model) => model.title)).toEqual(['Dune']);
    });

    it('Finds models without adding them to loaded collections', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });

        const bob = await new User({ name: 'Bob', age: 30 }).save({ containerUrl: 'local://others/' });

        await loadTrackedModels(User);

        // Act
        const model = await findTrackedModel(User, bob.requireUrl());

        // Assert
        expect(model?.name).toEqual('Bob');
        expect(getTrackedModels(User).map((user) => user.name)).toEqual(['Alice']);
    });

    it('Reuses tracked instances when loading collections', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const trackedAlice = await findTrackedModel(User, alice.requireUrl());

        // Act
        await loadTrackedModels(User);

        // Assert
        expect(getTrackedModels(User)).toHaveLength(1);
        expect(getTrackedModels(User)[0]).toBe(trackedAlice);
    });

    it('Replaces outdated tracked instances when loading collections', async () => {
        // Arrange
        vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

        const alice = await User.create({ name: 'Alice', age: 23 });
        const trackedAlice = await findTrackedModel(User, alice.requireUrl());

        vi.setSystemTime(new Date('2026-01-02T00:00:00Z'));

        await (await User.findOrFail(alice.requireUrl())).update({ name: 'Alicia' });

        // Act
        await loadTrackedModels(User);

        // Assert
        expect(getTrackedModels(User)).toHaveLength(1);
        expect(getTrackedModels(User)[0]).not.toBe(trackedAlice);
        expect(getTrackedModels(User)[0]?.name).toEqual('Alicia');
    });

    it('Restores cached models before collections are loaded', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });

        await TestingReactivityCache.set('users', [{ '@model': alice.serialize() }]);
        trackModels(User);

        // Act
        const { models: users } = useModels(User, { cacheKey: 'users' });

        await vi.waitFor(() => expect(users.value).toHaveLength(1));

        const restoredAlice = getTrackedModels(User)[0];

        await loadTrackedModels(User);

        // Assert
        expect(restoredAlice).not.toBe(alice);
        expect(restoredAlice?.name).toEqual('Alice');
        expect(getTrackedModels(User)).toHaveLength(1);
        expect(getTrackedModels(User)[0]).toBe(restoredAlice);
    });

    it('Stops listening to models when the reactive state is reset', async () => {
        // Arrange
        const user = await User.create({ name: 'Alice', age: 23 });
        const activeListeners = new Set<unknown>();
        const originalOn = User.on.bind(User);

        vi.spyOn(User as ModelConstructor, 'on').mockImplementation((event, listener) => {
            const stop = originalOn(event, listener as Parameters<typeof originalOn>[1]);

            activeListeners.add(stop);

            return () => {
                activeListeners.delete(stop);
                stop();
            };
        });

        reactiveModel(user);

        expect(activeListeners.size).toBeGreaterThan(0);

        // Act
        resetReactiveState();

        // Assert
        expect(activeListeners.size).toBe(0);
    });
});
