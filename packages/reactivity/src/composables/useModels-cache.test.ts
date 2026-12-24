import { useModels } from '@aerogel/reactivity/composables/useModels';
import { clearTrackedModels, getTrackedModels, loadTrackedModels } from '@aerogel/reactivity/lib/tracking';
import { createShelf } from '@aerogel/reactivity/testing/shelves';
import Item from '@aerogel/reactivity/testing/stubs/models/Item';
import Post from '@aerogel/reactivity/testing/stubs/models/Post';
import Shelf from '@aerogel/reactivity/testing/stubs/models/Shelf';
import Task from '@aerogel/reactivity/testing/stubs/models/Task';
import User from '@aerogel/reactivity/testing/stubs/models/User';
import TestingReactivityCache from '@aerogel/reactivity/testing/TestingReactivityCache';
import { createUsers } from '@aerogel/reactivity/testing/users';
import { PromisedValue, after, getFacadeInstance } from '@noeldemartin/utils';
import type { ModelConstructor, SerializedModel } from 'soukai-bis';
import { describe, expect, it, vi } from 'vite-plus/test';
import { effectScope, nextTick, ref, toRaw } from 'vue';

describe('useModels cache', () => {
    it('Caches models', async () => {
        // Arrange
        await createUsers({ Alice: 23, Bob: 42 });

        // Act
        const { stale } = useModels(User, { where: ({ age }) => age > 30, cacheKey: 'users' });

        // Assert
        await vi.waitFor(async () => expect(await TestingReactivityCache.get('users')).toHaveLength(1));

        const cached = await TestingReactivityCache.get<{ '@model': SerializedModel }[]>('users');

        expect(cached?.[0]?.['@model'].nodes[0]?.attributes.name).toEqual('Bob');
        expect(stale.value).toBe(false);
    });

    it('Uses cached models while loading', async () => {
        // Arrange
        const [alice] = await createUsers({ Alice: 23, Bob: 42 });
        const resolveUsers = deferModels(User);

        await TestingReactivityCache.set('users', [{ '@model': alice?.serialize() }]);

        // Act
        const { models: users, status, stale } = useModels(User, { cacheKey: 'users' });
        const names = () => users.value.map(({ name }) => name);

        // Assert
        expect(stale.value).toBe(false);

        await vi.waitFor(() => expect(stale.value).toBe(true));

        expect(status.value).toBe('pending');
        expect(names()).toEqual(['Alice']);
        expect(getTrackedModels(User)).toEqual([]);

        // Act - Load
        resolveUsers();

        // Assert - Load
        await vi.waitFor(() => expect(status.value).toBe('success'));

        expect(stale.value).toBe(false);
        expect(names()).toEqual(['Alice', 'Bob']);
        expect(toRaw(users.value[0])).toBe(getTrackedModels(User)[0]);
    });

    it('Restores declared relations missing in tracked models', async () => {
        // Arrange
        const shelf = await createShelf('Fruits', ['Apple']);

        await shelf.loadRelation('items');
        await TestingReactivityCache.set('shelves', [{ '@model': shelf.serialize() }]);
        await loadTrackedModels(Shelf);

        const resolveItems = deferModels(Item);

        // Act
        const { models: shelves, stale, loaded } = useModels(Shelf, { load: { items: true }, cacheKey: 'shelves' });
        const items = () => shelves.value.map((model) => model.items.map(({ name }) => name));

        // Assert
        await vi.waitFor(() => expect(stale.value).toBe(true));

        expect(items()).toEqual([['Apple']]);

        // Act - Load
        resolveItems();

        // Assert - Load
        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(items()).toEqual([['Apple']]);
        expect(toRaw(shelves.value[0])).toBe(getTrackedModels(Shelf)[0]);
    });

    it.each([
        ['created', (shelf: Shelf) => Item.create({ name: 'Pear', shelfUrl: shelf.url }), ['Apple', 'Pear']],
        ['updated', (_: Shelf, apple?: Item) => apple?.update({ name: 'Orange' }), ['Orange']],
        ['deleted', (_: Shelf, apple?: Item) => apple?.delete(), []],
    ])('Reads declared relations again when related models were %s after caching', async (_, change, expectedNames) => {
        // Arrange
        const shelf = await createShelf('Fruits', ['Apple']);
        const [apple] = await Item.all();

        await shelf.loadRelation('items');
        await TestingReactivityCache.set('shelves', [{ '@model': shelf.serialize() }]);
        await change(shelf, apple);

        const resolveShelves = deferModels(Shelf);
        const { models: shelves, stale, loaded } = useModels(Shelf, { load: { items: true }, cacheKey: 'shelves' });
        const names = () => shelves.value.flatMap(({ items }) => items.map(({ name }) => name)).sort();

        await vi.waitFor(() => expect(stale.value).toBe(true));

        // Act
        resolveShelves();

        // Assert
        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(names()).toEqual(expectedNames);
    });

    it('Restores declared computed attributes', async () => {
        // Arrange
        const post = await Post.create({ title: 'Hello' });

        await post.getComputedAttribute('titleLength').updateValue();
        await TestingReactivityCache.set('posts', [{ '@model': post.serialize() }]);

        deferModels(Post);

        // Act
        const { models: posts, stale } = useModels(Post, { load: { titleLength: true }, cacheKey: 'posts' });

        // Assert
        await vi.waitFor(() => expect(stale.value).toBe(true));

        expect(posts.value.map(({ titleLength }) => titleLength.value)).toEqual([5]);
    });

    it('Ignores cached models without declared relations', async () => {
        // Arrange
        const shelf = await Shelf.create({ name: 'Fruits' });
        const cachedShelf = await Shelf.find(shelf.requireUrl());

        await TestingReactivityCache.set('shelves', [{ '@model': cachedShelf?.serialize() }]);

        const resolveShelves = deferModels(Shelf);

        // Act
        const { models: shelves, stale, loaded } = useModels(Shelf, { load: { items: true }, cacheKey: 'shelves' });

        await after(50);

        // Assert
        expect(stale.value).toBe(false);
        expect(loaded.value).toBe(false);
        expect(shelves.value.every((model) => model.isRelationLoaded('items'))).toBe(true);

        // Act - Load
        resolveShelves();

        // Assert - Load
        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(shelves.value[0]?.items).toEqual([]);
    });

    it('Caches mapped values', async () => {
        // Arrange
        deferModels(User);

        await TestingReactivityCache.set('names', ['Alice']);

        // Act
        const { models: names, stale, loaded } = useModels(User, { map: ({ name }) => name, cacheKey: 'names' });

        // Assert
        await vi.waitFor(() => expect(stale.value).toBe(true));

        expect(names.value).toEqual(['Alice']);
        expect(loaded.value).toBe(false);
    });

    it('Preserves the shape of mapped values with soft-deleted models', async () => {
        // Arrange
        const task = await Task.create({ name: 'Test' });

        await task.softDelete();
        await TestingReactivityCache.set('tasks', [{ task: { '@model': task.serialize() } }]);

        deferModels(Task);

        // Act
        const { models: tasks, stale } = useModels(Task, { map: (model) => ({ task: model }), cacheKey: 'tasks' });

        // Assert
        await vi.waitFor(() => expect(stale.value).toBe(true));

        expect(tasks.value.map((item) => item.task?.name)).toEqual(['Test']);
    });

    it.each([
        ['the cache is cleared', () => TestingReactivityCache.clear()],
        ['its key is deleted', () => TestingReactivityCache.delete('names')],
        ['tracked models are cleared', async () => clearTrackedModels()],
    ])('Clears cached values and pending writes when %s', async (_, clear) => {
        // Arrange
        await createUsers({ Alice: 23 });

        const { models: names, loaded } = useModels(User, { map: ({ name }) => name, cacheKey: 'names' });

        await vi.waitFor(() => expect(loaded.value).toBe(true));
        await nextTick();

        // Act
        await clear();
        await after(600);

        clearTrackedModels();

        // Assert
        expect(names.value).toEqual([]);
        expect(await TestingReactivityCache.get('names')).toBeUndefined();
    });

    it('Ignores cached models that were missing when reading specified urls', async () => {
        // Arrange
        const [alice] = await createUsers({ Alice: 23 });
        const url = alice?.requireUrl() as string;
        const cached = new PromisedValue<unknown>();

        await alice?.delete();

        vi.spyOn(getFacadeInstance(TestingReactivityCache), 'get').mockReturnValueOnce(cached);

        const { models: users, status, stale } = useModels(User, { only: [url], cacheKey: 'users' });

        await vi.waitFor(() => expect(status.value).not.toBe('pending'));

        // Act
        cached.resolve([{ '@model': alice?.serialize() }]);

        await after(50);

        // Assert
        expect(users.value).toEqual([]);
        expect(stale.value).toBe(false);
        expect(getTrackedModels(User)).toEqual([]);
    });

    it('Restores cached models without tracking their collections', async () => {
        // Arrange
        const shelf = await Shelf.create({ name: 'Fruits' });

        await TestingReactivityCache.set('shelves', [{ '@model': shelf.serialize() }]);

        deferModels(User);

        // Act
        const { stale } = useModels(User, { map: (user): User | Shelf => user, cacheKey: 'shelves' });

        // Assert
        await vi.waitFor(() => expect(stale.value).toBe(true));

        expect(() => useModels(Shelf, { depth: 2 })).not.toThrow();
    });

    it('Ignores cached models when their key is deleted while restoring them', async () => {
        // Arrange
        const [alice] = await createUsers({ Alice: 23 });
        const cached = new PromisedValue<unknown>();

        deferModels(User);
        vi.spyOn(getFacadeInstance(TestingReactivityCache), 'get').mockReturnValueOnce(cached);

        const { models: users, stale } = useModels(User, { cacheKey: 'users' });

        // Act
        await TestingReactivityCache.delete('users');

        cached.resolve([{ '@model': alice?.serialize() }]);

        await after(50);

        // Assert
        expect(users.value).toEqual([]);
        expect(stale.value).toBe(false);
        expect(getTrackedModels(User)).toEqual([]);
    });

    it('Ignores cached models from previous urls', async () => {
        // Arrange
        const [alice, bob] = (await createUsers({ Alice: 23, Bob: 42 })) as [User, User];
        const urls = ref([alice.requireUrl()]);
        const { models: users, status } = useModels(User, { only: urls, cacheKey: 'users' });
        const names = () => users.value.map(({ name }) => name);

        await vi.waitFor(() => expect(names()).toEqual(['Alice']));

        // Act
        urls.value = [bob.requireUrl()];

        // Assert
        expect(status.value).toBe('pending');
        expect(names()).toEqual([]);

        await vi.waitFor(() => expect(names()).toEqual(['Bob']));
    });

    it('Skips restoring cached models that are already loaded', async () => {
        // Arrange
        await createUsers({ Alice: 23 });
        await loadTrackedModels(User);

        const getCached = vi.spyOn(getFacadeInstance(TestingReactivityCache), 'get');

        // Act
        const { loaded } = useModels(User, { cacheKey: 'users' });

        // Assert
        expect(loaded.value).toBe(true);
        expect(getCached).not.toHaveBeenCalled();
    });

    it('Discards pending writes when its scope is disposed', async () => {
        // Arrange
        const scope = effectScope();

        await createUsers({ Alice: 23 });

        const result = scope.run(() => useModels(User, { cacheKey: 'users' }));

        await vi.waitFor(() => expect(result?.loaded.value).toBe(true));
        await nextTick();

        // Act
        scope.stop();

        await TestingReactivityCache.clear();
        await after(600);

        // Assert
        expect(await TestingReactivityCache.get('users')).toBeUndefined();
    });

    function deferModels(modelClass: typeof User | typeof Item | typeof Post | typeof Shelf | typeof Task): () => void {
        const deferred = new PromisedValue<void>();
        const originalAll = modelClass.all.bind(modelClass);

        vi.spyOn(modelClass as ModelConstructor, 'all').mockImplementation(async (...args) => {
            await deferred;

            return originalAll(...args);
        });

        return () => deferred.resolve();
    }
});
