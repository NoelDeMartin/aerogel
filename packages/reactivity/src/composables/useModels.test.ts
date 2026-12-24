import { useModels } from '@aerogel/reactivity/composables/useModels';
import { getTrackedModelsData } from '@aerogel/reactivity/internals/tracking';
import { setReactivityConfig } from '@aerogel/reactivity/lib/config';
import { clearTrackedModels, getTrackedModels, refreshTrackedModels } from '@aerogel/reactivity/lib/tracking';
import { removeNameFromDocument } from '@aerogel/reactivity/testing/documents';
import Item from '@aerogel/reactivity/testing/stubs/models/Item';
import Shelf from '@aerogel/reactivity/testing/stubs/models/Shelf';
import Task from '@aerogel/reactivity/testing/stubs/models/Task';
import User from '@aerogel/reactivity/testing/stubs/models/User';
import { PromisedValue, after, forceEnv } from '@noeldemartin/utils';
import { requireEngine } from 'soukai-bis';
import { describe, expect, it, vi } from 'vite-plus/test';
import { nextTick, ref, toRaw, watch, watchEffect } from 'vue';

describe('useModels', () => {
    it('Loads model collections on demand', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });

        // Act
        const { models: users, loading, refreshing } = useModels(User);

        // Assert
        expect(loading.value).toBe(true);
        expect(refreshing.value).toBe(true);

        await vi.waitFor(() => expect(loading.value).toBe(false));

        expect(refreshing.value).toBe(false);

        expect(users.value.map((user) => user.name)).toEqual(['Alice']);

        await User.create({ name: 'Bob', age: 30 });

        expect(users.value).toHaveLength(2);
    });

    it('Includes soft-deleted models on demand', async () => {
        // Arrange
        const task = await Task.create({ name: 'Soft-deleted' });

        await Task.create({ name: 'Active' });
        await task.softDelete();

        // Act
        const { models: activeTasks, loading } = useModels(Task);
        const { models: allTasks } = useModels(Task, { includeSoftDeleted: true });

        // Assert
        await vi.waitFor(() => expect(loading.value).toBe(false));

        expect(activeTasks.value.map(({ name }) => name)).toEqual(['Active']);
        expect(allTasks.value.map(({ name }) => name)).toEqual(['Soft-deleted', 'Active']);
    });

    it('Reacts to relation changes in model collections', async () => {
        // Arrange
        const itemsCount: number[] = [];
        const shelf = await Shelf.create({ name: 'Shelf' });

        await Item.create({ name: 'Item', shelfUrl: shelf.url });

        const { models: shelves, loading } = useModels(Shelf);

        await vi.waitFor(() => expect(loading.value).toBe(false));

        watchEffect(() => itemsCount.push(shelves.value[0]?.getRelation('items').getLoadedModels().length ?? 0));

        // Act
        await toRaw(shelves.value[0])?.loadRelation('items');

        // Assert
        await vi.waitFor(() => expect(itemsCount.at(-1)).toBe(1));
    });

    it('Refreshes model collections without loading', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });

        const { loading, refreshing } = useModels(User);

        await vi.waitFor(() => expect(loading.value).toBe(false));

        // Act
        const refresh = refreshTrackedModels(User);

        // Assert
        expect(loading.value).toBe(false);
        expect(refreshing.value).toBe(true);

        await refresh;

        expect(loading.value).toBe(false);
        expect(refreshing.value).toBe(false);
    });

    it('Loads specified urls without loading the full collection', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const bob = await User.create({ name: 'Bob', age: 30 });
        const readSpy = vi.spyOn(requireEngine(), 'readDocument');
        const allSpy = vi.spyOn(User, 'all');

        // Act - Initial call
        const { models: users, loading } = useModels(User, { only: [alice.requireUrl()] });

        await vi.waitFor(() => expect(loading.value).toBe(false));

        // Assert
        expect(modelUrls(users)).toEqual([alice.url]);
        expect(getTrackedModelsData(User).loaded.value).toBe(false);
        expect(getTrackedModels(User).map((user) => user.url)).toEqual([alice.url]);
        expect(readSpy).toHaveBeenCalledTimes(1);
        expect(readSpy).toHaveBeenCalledWith(alice.requireDocumentUrl());
        expect(allSpy).not.toHaveBeenCalled();

        // Act - Call with a new url
        const { models: bothUsers, loading: loadingBoth } = useModels(User, {
            only: [alice.requireUrl(), bob.requireUrl()],
        });

        await vi.waitFor(() => expect(loadingBoth.value).toBe(false));

        // Assert
        expect(modelUrls(bothUsers)).toEqual([alice.url, bob.url]);
        expect(readSpy).toHaveBeenCalledTimes(2);
        expect(readSpy).toHaveBeenLastCalledWith(bob.requireDocumentUrl());
    });

    it('Keeps separate loading states for filtered useModels calls', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const bob = await User.create({ name: 'Bob', age: 30 });
        const { resolve } = deferDocumentReads([bob]);

        // Act
        const { models: aliceModels, loading: loadingAlice } = useModels(User, { only: [alice.requireUrl()] });
        const { models: bobModels, loading: loadingBob } = useModels(User, { only: [bob.requireUrl()] });

        await vi.waitFor(() => expect(loadingAlice.value).toBe(false));

        // Assert
        expect(modelUrls(aliceModels)).toEqual([alice.url]);
        expect(loadingBob.value).toBe(true);
        expect(bobModels.value).toHaveLength(0);

        resolve(bob);

        await vi.waitFor(() => expect(loadingBob.value).toBe(false));
        expect(modelUrls(bobModels)).toEqual([bob.url]);
    });

    it('Reacts to changes in a urls ref', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const bob = await User.create({ name: 'Bob', age: 30 });
        const readSpy = vi.spyOn(requireEngine(), 'readDocument');
        const allSpy = vi.spyOn(User, 'all');
        const urls = ref<string[]>([]);

        // Act - Initial empty ref
        const { models: users, loading } = useModels(User, { only: urls });

        // Assert
        expect(loading.value).toBe(false);
        expect(users.value).toEqual([]);
        expect(readSpy).not.toHaveBeenCalled();
        expect(allSpy).not.toHaveBeenCalled();

        // Act - Add first url
        urls.value = [alice.requireUrl()];
        await vi.waitFor(() => expect(loading.value).toBe(false));

        // Assert
        expect(modelUrls(users)).toEqual([alice.url]);
        expect(readSpy).toHaveBeenCalledTimes(1);
        expect(readSpy).toHaveBeenCalledWith(alice.requireDocumentUrl());

        // Act - Mutate array in-place to add second url
        urls.value.push(bob.requireUrl());
        await nextTick();
        await vi.waitFor(() => expect(loading.value).toBe(false));

        // Assert
        expect(modelUrls(users)).toEqual([alice.url, bob.url]);
        expect(readSpy).toHaveBeenCalledTimes(2);
        expect(readSpy).toHaveBeenLastCalledWith(bob.requireDocumentUrl());

        // Act - Shrink urls ref to already-loaded model
        urls.value = [bob.requireUrl()];
        await nextTick();

        // Assert
        expect(modelUrls(users)).toEqual([bob.url]);
        expect(readSpy).toHaveBeenCalledTimes(2);
        expect(allSpy).not.toHaveBeenCalled();
    });

    it('Reacts to changes in a urls getter', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const bob = await User.create({ name: 'Bob', age: 30 });
        const urls = ref([alice.requireUrl()]);
        const { models: users, loading } = useModels(User, { only: () => urls.value });

        await vi.waitFor(() => expect(loading.value).toBe(false));

        // Act
        urls.value = [bob.requireUrl()];

        const loadingAfterChange = loading.value;

        await vi.waitFor(() => expect(loading.value).toBe(false));

        // Assert
        expect(loadingAfterChange).toBe(true);
        expect(modelUrls(users)).toEqual([bob.url]);
    });

    it('Keeps loading true until the latest urls ref update finishes', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const bob = await User.create({ name: 'Bob', age: 30 });
        const { readSpy, resolve } = deferDocumentReads([alice, bob]);
        const urls = ref([alice.requireUrl()]);

        // Act
        const { models: users, loading } = useModels(User, { only: urls });

        expect(loading.value).toBe(true);

        urls.value = [bob.requireUrl()];
        await nextTick();

        expect(loading.value).toBe(true);

        resolve(alice);
        await readSpy.mock.results[0]?.value;
        await after(0);

        expect(loading.value).toBe(true);

        resolve(bob);
        await vi.waitFor(() => expect(loading.value).toBe(false));

        expect(modelUrls(users)).toEqual([bob.url]);
    });

    it('Replaces tracked models with newer ones when loading urls', async () => {
        // Arrange
        vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

        const alice = await User.create({ name: 'Alice', age: 23 });
        const staleAlice = await User.find(alice.requireUrl());

        vi.setSystemTime(new Date('2026-01-02T00:00:00Z'));

        await alice.update({ name: 'Alice Cooper' });

        const { resolve } = deferDocumentReads([alice]);

        // Act
        const { loading } = useModels(User, { only: [alice.requireUrl()] });

        getTrackedModelsData(User).modelsMap.add(staleAlice as User & { url: string });
        resolve(alice);

        await vi.waitFor(() => expect(loading.value).toBe(false));

        // Assert
        expect(getTrackedModels(User).map((user) => user.name)).toEqual(['Alice Cooper']);
    });

    it('Keeps tracked models when loaded urls are not newer', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const { resolve } = deferDocumentReads([alice]);

        // Act
        const { loading } = useModels(User, { only: [alice.requireUrl()] });

        getTrackedModelsData(User).modelsMap.add(alice as User & { url: string });
        resolve(alice);

        await vi.waitFor(() => expect(loading.value).toBe(false));

        // Assert
        expect(getTrackedModels(User)).toHaveLength(1);
        expect(getTrackedModels(User)[0]).toBe(alice);
    });

    it('Updates models and loaded together', async () => {
        // Arrange
        const names: string[][] = [];

        await User.create({ name: 'Alice', age: 23 });

        const { models: users, loaded } = useModels(User);

        // Act
        watch(loaded, () => names.push(users.value.map((user) => user.name)), { flush: 'sync' });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Assert
        expect(names).toEqual([['Alice']]);
    });

    it('Keeps errors until a read succeeds', async () => {
        // Arrange
        const reportError = vi.fn();
        const readError = new Error('Read failed');

        setReactivityConfig({ reportError });
        await User.create({ name: 'Alice', age: 23 });
        vi.spyOn(User, 'all').mockRejectedValueOnce(readError);

        // Act - Fail
        const { models: users, loading, refreshing, loaded, error, refresh } = useModels(User);

        await vi.waitFor(() => expect(loading.value).toBe(false));

        // Assert
        expect(error.value).toBe(readError);
        expect(loaded.value).toBe(false);
        expect(reportError).toHaveBeenCalledExactlyOnceWith(readError);

        // Act - Retry
        const retry = refresh();

        // Assert
        expect(error.value).toBe(readError);
        expect(loading.value).toBe(true);
        expect(refreshing.value).toBe(true);

        await retry;

        expect(error.value).toBeNull();
        expect(loading.value).toBe(false);
        expect(loaded.value).toBe(true);
        expect(users.value.map((user) => user.name)).toEqual(['Alice']);
    });

    it('Removes models when refreshing fails', async () => {
        // Arrange
        const readError = new Error('Read failed');

        setReactivityConfig({ reportError: vi.fn() });
        await User.create({ name: 'Alice', age: 23 });

        const { models: users, loaded, error, refresh } = useModels(User);

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        vi.spyOn(User, 'all').mockRejectedValueOnce(readError);

        // Act
        await refresh();

        // Assert
        expect(users.value).toEqual([]);
        expect(loaded.value).toBe(false);
        expect(error.value).toBe(readError);
        expect(getTrackedModels(User)).toEqual([]);
    });

    it('Reads urls again when refreshing the full collection fails', async () => {
        // Arrange
        setReactivityConfig({ reportError: vi.fn() });

        const alice = await User.create({ name: 'Alice', age: 23 });
        const { loaded: allLoaded, refresh } = useModels(User);
        const { models: users, loaded } = useModels(User, { only: [alice.requireUrl()] });

        await vi.waitFor(() => expect(allLoaded.value && loaded.value).toBe(true));

        vi.spyOn(User, 'all').mockRejectedValueOnce(new Error('Read failed'));

        // Act
        await refresh();

        // Assert
        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(allLoaded.value).toBe(false);
        expect(modelUrls(users)).toEqual([alice.url]);
    });

    it('Exposes state', async () => {
        // Arrange
        const readError = new Error('Read failed');
        const alice = await User.create({ name: 'Alice', age: 23 });

        setReactivityConfig({ reportError: vi.fn() });

        const { models: users, state, status, refresh } = useModels(User);

        // Assert - Pending
        expect(status.value).toBe('pending');
        expect(state.value).toEqual({ status: 'pending' });

        // Act - Read
        await vi.waitFor(() => expect(status.value).toBe('success'));

        // Assert
        expect(state.value.status === 'success' && state.value.models).toBe(users.value);
        expect(modelUrls(users)).toEqual([alice.url]);

        // Act - Fail
        vi.spyOn(User, 'all').mockRejectedValueOnce(readError);

        await refresh();

        // Assert
        expect(status.value).toBe('error');
        expect(state.value).toEqual({ status: 'error', error: readError });

        // Act - Clear
        clearTrackedModels();

        // Assert
        expect(state.value).toEqual({ status: 'pending' });
    });

    it('Changes models and state at the same time', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });

        setReactivityConfig({ reportError: vi.fn() });

        const all = useModels(User);
        const only = useModels(User, { only: [alice.requireUrl()] });
        const changes: Record<string, string[]> = { all: [], only: [] };
        const inconsistencies: boolean[] = [];

        for (const [name, { models, state, loaded, error }] of Object.entries({ all, only })) {
            watch(
                [state, models],
                () => {
                    const { status } = state.value;

                    changes[name]?.push(`${status}:${models.value.length}`);
                    inconsistencies.push(loaded.value !== (status === 'success'));
                    inconsistencies.push((error.value !== null) !== (status === 'error'));
                },
                { flush: 'sync' },
            );
        }

        await vi.waitFor(() => expect(all.loaded.value && only.loaded.value).toBe(true));

        // Act
        vi.spyOn(User, 'all').mockRejectedValueOnce(new Error('Read failed'));

        await all.refresh();
        await all.refresh();
        await vi.waitFor(() => expect(only.loaded.value).toBe(true));

        clearTrackedModels();

        // Assert
        expect(inconsistencies).not.toContain(true);
        expect(changes.all).toEqual(expect.arrayContaining(['success:1', 'error:0', 'pending:0']));
        expect(changes.all).not.toContain('success:0');
        expect(changes.all).not.toContain('error:1');
        expect(changes.only).toEqual(expect.arrayContaining(['success:1', 'pending:0']));
        expect(changes.only).not.toContain('success:0');
    });

    it('Leaves models empty after the collection fails', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });

        setReactivityConfig({ reportError: vi.fn() });
        vi.spyOn(User, 'all').mockRejectedValueOnce(new Error('Read failed'));

        const all = useModels(User);

        await vi.waitFor(() => expect(all.status.value).toBe('error'));

        // Act
        const only = useModels(User, { only: [alice.requireUrl()] });

        await vi.waitFor(() => expect(only.loaded.value).toBe(true));

        const bob = await User.create({ name: 'Bob', age: 30 });

        // Assert
        expect(all.models.value).toEqual([]);
        expect(modelUrls(only.models)).toEqual([alice.url]);

        // Act - Retry
        await all.refresh();

        // Assert
        expect(modelUrls(all.models).sort()).toEqual([alice.requireUrl(), bob.requireUrl()].sort());
    });

    it('Exposes errors from specified urls when the full collection fails as well', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });

        setReactivityConfig({ reportError: vi.fn() });

        const all = useModels(User);
        const only = useModels(User, { only: [alice.requireUrl()] });

        await vi.waitFor(() => expect(all.loaded.value && only.loaded.value).toBe(true));

        vi.spyOn(User, 'all').mockRejectedValueOnce(new Error('Storage error'));
        vi.spyOn(requireEngine(), 'readDocument').mockRejectedValueOnce(new Error('Storage error'));

        // Act
        await all.refresh();
        await vi.waitFor(() => expect(only.refreshing.value).toBe(false));

        // Assert
        expect(only.models.value).toEqual([]);
        expect(only.status.value).toBe('error');
    });

    it.each([
        ['collections', () => useModels(User)],
        ['specified urls', (url: string) => useModels(User, { only: [url] })],
    ])('Does not track reads in effects calling refresh with %s', async (_, useTestingModels) => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const { status, refresh } = useTestingModels(alice.requireUrl());
        const infiniteLoopThreshold = 5;
        const effect = vi.fn(() => {
            effect.mock.calls.length < infiniteLoopThreshold && void refresh();
        });

        await vi.waitFor(() => expect(status.value).toBe('success'));

        // Act
        watchEffect(effect);
        await after(20);

        // Assert
        expect(effect).toHaveBeenCalledOnce();
    });

    it('Finishes reading without waiting for error reports', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const reportError = vi.fn(() => new Promise(() => {}));

        await User.create({ name: 'Bob', age: 30 });
        await removeNameFromDocument(alice);

        setReactivityConfig({ reportError });

        // Act
        const all = useModels(User);
        const only = useModels(User, { only: [alice.requireUrl()] });

        // Assert
        await vi.waitFor(() => expect(all.status.value).toBe('success'));
        await vi.waitFor(() => expect(only.status.value).toBe('error'));
        await vi.waitFor(() => expect(only.refreshing.value).toBe(false));

        expect(only.loading.value).toBe(false);
        expect(all.models.value.map(({ name }) => name)).toEqual(['Bob']);
        expect(reportError).toHaveBeenCalled();
    });

    it('Stays loaded when changing specified urls without missing models', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const bob = await User.create({ name: 'Bob', age: 30 });
        const urls = ref([alice.requireUrl(), bob.requireUrl()]);
        const { models: users, status } = useModels(User, { only: urls });
        const statuses: string[] = [];

        await vi.waitFor(() => expect(status.value).toBe('success'));

        watch(status, (value) => statuses.push(value), { flush: 'sync' });

        // Act
        urls.value = [...urls.value];
        await after(0);

        urls.value = [alice.requireUrl()];
        await after(0);

        urls.value.push(bob.requireUrl());
        await after(0);

        // Assert
        expect(statuses).toEqual([]);
        expect(modelUrls(users)).toEqual([alice.url, bob.url]);
    });

    it('Reads specified urls without models once', async () => {
        // Arrange
        const missingUrl = 'https://www.example.com/movies/1';
        const readSpy = vi.spyOn(requireEngine(), 'readDocument');

        // Act
        const { models: users, loaded } = useModels(User, { only: [missingUrl] });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Assert
        expect(users.value).toEqual([]);
        expect(readSpy).toHaveBeenCalledExactlyOnceWith(missingUrl);
    });

    it('Remembers specified urls without models', async () => {
        // Arrange
        const missingUrl = 'https://www.example.com/movies/1';
        const alice = await User.create({ name: 'Alice', age: 23 });
        const urls = ref([missingUrl]);
        const all = useModels(User);
        const { models: users, status } = useModels(User, { only: urls });

        await vi.waitFor(() => expect(all.loaded.value && status.value === 'success').toBe(true));

        const statuses: string[] = [];
        const readSpy = vi.spyOn(requireEngine(), 'readDocument');

        watch(status, (value) => statuses.push(value), { flush: 'sync' });

        // Act
        urls.value.push(alice.requireUrl());

        await after(0);

        // Assert
        expect(modelUrls(users)).toEqual([alice.url]);
        expect(statuses).toEqual([]);
        expect(readSpy).not.toHaveBeenCalled();
    });

    it('Updates models when other instances are saved', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const { models: users, loaded } = useModels(User);

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Act
        await (await User.find(alice.requireUrl()))?.update({ name: 'Alice Cooper' });

        // Assert
        await vi.waitFor(() => expect(users.value.map(({ name }) => name)).toEqual(['Alice Cooper']));
    });

    it('Leaves out models saved in other containers', async () => {
        // Arrange
        const containerUrl = 'https://alice.example/';

        await User.create({ name: 'Alice', age: 23 });

        const { models: users, loaded, refresh } = useModels(User);
        const userNames = () => users.value.map(({ name }) => name);

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Act - Create
        const bob = await new User({ name: 'Bob', age: 30 }).save({ containerUrl });

        // Assert - Create
        expect(userNames()).toEqual(['Alice']);

        // Act - Update
        await refresh();
        await bob.update({ age: 31 });

        // Assert - Update
        expect(userNames()).toEqual(['Alice']);

        // Act - Create while refreshing
        const refreshed = refresh();

        await new User({ name: 'Charlie', age: 40 }).save({ containerUrl });
        await refreshed;

        // Assert - Create while refreshing
        expect(userNames()).toEqual(['Alice']);
    });

    it('Reads missing models when specified urls are mutated', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const bob = await User.create({ name: 'Bob', age: 30 });
        const urls = ref([alice.requireUrl()]);
        const { models: users, status } = useModels(User, { only: urls });

        await vi.waitFor(() => expect(status.value).toBe('success'));

        // Act
        urls.value.push(bob.requireUrl());

        // Assert
        expect(status.value).toBe('pending');

        await vi.waitFor(() => expect(status.value).toBe('success'));

        expect(modelUrls(users)).toEqual([alice.url, bob.url]);
    });

    it('Keeps unsaved changes when other instances are saved', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const { models: users, loaded } = useModels(User);

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        toRaw(users.value[0])?.setAttribute('name', 'Unsaved');

        // Act
        await (await User.find(alice.requireUrl()))?.update({ age: 24 });
        await after(20);

        // Assert
        expect(users.value.map(({ name }) => name)).toEqual(['Unsaved']);
        expect(toRaw(users.value[0])?.isDirty('name')).toBe(true);
    });

    it('Exposes errors from specified urls', async () => {
        // Arrange
        const reportError = vi.fn();
        const alice = await User.create({ name: 'Alice', age: 23 });
        const bob = await User.create({ name: 'Bob', age: 30 });
        const charlie = await User.create({ name: 'Charlie', age: 40 });
        const failingUrls = new Set<string>();
        const engine = requireEngine();
        const originalReadDocument = engine.readDocument.bind(engine);

        setReactivityConfig({ reportError });
        vi.spyOn(engine, 'readDocument').mockImplementation(async (url) => {
            if (failingUrls.has(url)) {
                throw new Error(`Failed ${url}`);
            }

            return originalReadDocument(url);
        });

        const {
            models: users,
            loaded,
            error,
            refresh,
        } = useModels(User, { only: [alice.requireUrl(), bob.requireUrl(), charlie.requireUrl()] });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Act - Multiple errors
        failingUrls.add(bob.requireDocumentUrl()).add(charlie.requireDocumentUrl());

        await refresh();

        // Assert
        expect(modelUrls(users)).toEqual([alice.url]);
        expect(loaded.value).toBe(false);
        expect(error.value).toBeInstanceOf(AggregateError);
        expect((error.value as AggregateError).errors.map((urlError) => urlError.cause.message)).toEqual([
            `Failed ${bob.requireDocumentUrl()}`,
            `Failed ${charlie.requireDocumentUrl()}`,
        ]);
        expect(reportError).toHaveBeenCalledOnce();

        // Act - Single error
        failingUrls.delete(bob.requireDocumentUrl());

        await refresh();

        // Assert
        expect(modelUrls(users)).toEqual([alice.url, bob.url]);
        expect(error.value).not.toBeInstanceOf(AggregateError);
        expect((error.value as { cause: Error }).cause.message).toEqual(`Failed ${charlie.requireDocumentUrl()}`);

        // Act - Success
        failingUrls.clear();

        await refresh();

        // Assert
        expect(users.value).toHaveLength(3);
        expect(loaded.value).toBe(true);
        expect(error.value).toBeNull();
    });

    it('Exposes errors from specified urls in loaded collections', async () => {
        // Arrange
        const reportError = vi.fn();
        const alice = await User.create({ name: 'Alice', age: 23 });
        const bob = await User.create({ name: 'Bob', age: 30 });
        const missingUrl = `${User.defaultContainerUrl}missing#it`;

        await removeNameFromDocument(bob);

        setReactivityConfig({ reportError });

        const all = useModels(User);

        await vi.waitFor(() => expect(all.loaded.value).toBe(true));

        const readDocument = vi.spyOn(requireEngine(), 'readDocument');

        // Act
        const invalid = useModels(User, { only: [alice.requireUrl(), bob.requireUrl()] });
        const valid = useModels(User, { only: [alice.requireUrl(), missingUrl] });

        await vi.waitFor(() => expect(invalid.loading.value || valid.loading.value).toBe(false));

        // Assert
        expect(modelUrls(invalid.models)).toEqual([alice.url]);
        expect(invalid.loaded.value).toBe(false);
        expect(invalid.error.value).toBe(reportError.mock.calls[0]?.[0]);
        expect(modelUrls(valid.models)).toEqual([alice.url]);
        expect(valid.loaded.value).toBe(true);
        expect(valid.error.value).toBeNull();
        expect(all.loaded.value).toBe(true);
        expect(all.error.value).toBeNull();
        expect(reportError).toHaveBeenCalledOnce();
        expect(readDocument).not.toHaveBeenCalled();

        // Act - Replace the invalid document
        await requireEngine().deleteDocument(bob.requireDocumentUrl());
        await new User({ url: bob.requireUrl(), name: 'Bobby', age: 30 }).save();

        // Assert
        expect(modelUrls(invalid.models)).toEqual([alice.url, bob.url]);
        expect(invalid.loaded.value).toBe(true);
        expect(invalid.error.value).toBeNull();
    });

    it('Keeps errors from specified urls outside of the collection', async () => {
        // Arrange
        const alice = await new User({ name: 'Alice', age: 23 }).save({ containerUrl: 'https://alice.example/' });

        await removeNameFromDocument(alice);

        setReactivityConfig({ reportError: vi.fn() });

        const { loaded, error } = useModels(User, { only: [alice.requireUrl()] });

        await vi.waitFor(() => expect(error.value).not.toBeNull());

        // Act
        const all = useModels(User);

        await vi.waitFor(() => expect(all.loaded.value).toBe(true));

        // Assert
        expect(error.value).not.toBeNull();
        expect(loaded.value).toBe(false);
    });

    it('Keeps models from other containers apart from the collection', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const bob = await new User({ name: 'Bob', age: 30 }).save({ containerUrl: 'https://alice.example/' });
        const urls = [alice.requireUrl(), bob.requireUrl()];
        const requestedBefore = useModels(User, { only: urls });

        await vi.waitFor(() => expect(requestedBefore.loaded.value).toBe(true));

        // Act
        const all = useModels(User);

        await vi.waitFor(() => expect(all.loaded.value).toBe(true));

        const requestedAfter = useModels(User, { only: urls });

        await vi.waitFor(() => expect(requestedAfter.loaded.value).toBe(true));

        // Assert
        expect(modelUrls(all.models)).toEqual([alice.url]);
        expect(modelUrls(requestedBefore.models).sort()).toEqual([...urls].sort());
        expect(modelUrls(requestedAfter.models).sort()).toEqual([...urls].sort());
    });

    it('Exposes errors from specified urls in production', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });

        forceEnv('production');
        setReactivityConfig({ reportError: vi.fn() });
        vi.spyOn(requireEngine(), 'readDocument').mockRejectedValue(new Error('Storage error'));

        // Act
        const { loading, loaded, error } = useModels(User, { only: [alice.requireUrl()] });

        await vi.waitFor(() => expect(loading.value).toBe(false));

        // Assert
        expect(loaded.value).toBe(false);
        expect((error.value as { cause: Error }).cause.message).toEqual('Storage error');
    });

    it('Discards reads that were in progress when models are cleared', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const { readSpy, resolve } = deferDocumentReads([alice]);
        const originalAll = User.all.bind(User);
        const allPaused = new PromisedValue<void>();
        const allSpy = vi.spyOn(User, 'all').mockImplementation(async (...args) => {
            const models = await originalAll(...args);

            await allPaused;

            return models;
        });
        const all = useModels(User);
        const only = useModels(User, { only: [alice.requireUrl()] });

        await vi.waitFor(() => expect(allSpy).toHaveBeenCalled());
        await vi.waitFor(() => expect(readSpy).toHaveBeenCalled());

        // Act
        clearTrackedModels();
        allPaused.resolve();
        resolve(alice);

        await after(20);

        // Assert
        expect(getTrackedModels(User)).toEqual([]);

        for (const { loading, refreshing, loaded, error } of [all, only]) {
            expect(loading.value).toBe(false);
            expect(refreshing.value).toBe(false);
            expect(loaded.value).toBe(false);
            expect(error.value).toBeNull();
        }
    });

    function modelUrls(models: { value: Array<{ url: string }> }): string[] {
        return models.value.map((model) => model.url);
    }

    function deferDocumentReads(models: User[]) {
        const engine = requireEngine();
        const resolvers = new Map<string, () => void>();
        const deferredUrls = models.map((model) => model.requireDocumentUrl());
        const originalReadDocument = engine.readDocument.bind(engine);
        const readSpy = vi.spyOn(engine, 'readDocument').mockImplementation((url) => {
            if (!deferredUrls.includes(url)) {
                return originalReadDocument(url);
            }

            return new Promise((resolve) => {
                resolvers.set(url, () => resolve(originalReadDocument(url)));
            });
        });

        return {
            readSpy,
            resolve: (model: User) => resolvers.get(model.requireDocumentUrl())?.(),
        };
    }
});
