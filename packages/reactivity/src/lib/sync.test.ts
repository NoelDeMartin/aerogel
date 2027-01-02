import { useModels } from '@aerogel/reactivity/composables/useModels';
import { getTrackedUrls } from '@aerogel/reactivity/internals/locations';
import { getTrackedModelsData } from '@aerogel/reactivity/internals/tracking';
import UpdatedDocuments from '@aerogel/reactivity/internals/UpdatedDocuments';
import { setReactivityConfig } from '@aerogel/reactivity/lib/config';
import { clearTrackedModels, loadTrackedModels, trackModels } from '@aerogel/reactivity/lib/tracking';
import { removeNameFromDocument, replaceDocument } from '@aerogel/reactivity/testing/documents';
import Book from '@aerogel/reactivity/testing/stubs/models/Book';
import Chapter from '@aerogel/reactivity/testing/stubs/models/Chapter';
import Item from '@aerogel/reactivity/testing/stubs/models/Item';
import Post from '@aerogel/reactivity/testing/stubs/models/Post';
import Shelf from '@aerogel/reactivity/testing/stubs/models/Shelf';
import Task from '@aerogel/reactivity/testing/stubs/models/Task';
import User from '@aerogel/reactivity/testing/stubs/models/User';
import { bootTestingSync, connectTestingSync } from '@aerogel/reactivity/testing/sync';
import { PromisedValue, after, invade, urlRoute } from '@noeldemartin/utils';
import {
    ComputedAttributesCache,
    HasManyRelation,
    Model,
    SchemaHasRelationDefinition,
    Sync,
    bootModels,
    defineSchema,
    requireEngine,
    resetModelListeners,
    stopTrackingLocalChanges,
} from 'soukai-bis';
import type { SyncSession } from 'soukai-bis';
import { describe, expect, it, vi } from 'vite-plus/test';
import { computed, ref, toRaw } from 'vue';
import { z } from 'zod';

describe('Sync', () => {
    it('Discovers models in synced containers', async () => {
        // Act
        const session = await connectTestingSync([{ model: Post, registration: true }]);

        // Assert
        expect(getTrackedUrls(Post)).toEqual([session.requireRemoteContainerUrl(Post)]);
    });

    it('Reads models requested before booting again', async () => {
        // Arrange
        const containerUrl = 'https://alice.example/tasks/';
        const task = await new Task({ name: 'Synced' }).save({ containerUrl });

        setReactivityConfig({ reportError: vi.fn() });
        await new Task({ name: 'Local' }).save();

        const all = useModels(Task);

        await vi.waitFor(() => expect(all.loaded.value).toBe(true));

        vi.spyOn(requireEngine(), 'readDocument').mockRejectedValueOnce(new Error('Not ready'));

        const only = useModels(Task, { only: [task.requireUrl()] });

        await vi.waitFor(() => expect(only.error.value).not.toBeNull());

        // Act
        const boot = bootTestingSync(Task, { default: containerUrl });

        // Assert
        for (const { models, loading, loaded, error } of [all, only]) {
            expect(models.value).toEqual([]);
            expect(loading.value).toBe(true);
            expect(loaded.value).toBe(false);
            expect(error.value).toBeNull();
        }

        await boot;

        for (const { models, loaded } of [all, only]) {
            await vi.waitFor(() => expect(loaded.value).toBe(true));

            expect(models.value.map(({ name }) => name)).toEqual(['Synced']);
        }
    });

    it('Discards slow reads from before booting', async () => {
        // Arrange
        const containerUrl = 'https://alice.example/tasks/';
        const originalAll = Task.all.bind(Task);
        const readPaused = new PromisedValue<void>();
        const allSpy = vi.spyOn(Task, 'all').mockImplementationOnce(async (...args) => {
            const models = await originalAll(...args);

            await readPaused;

            return models;
        });

        await new Task({ name: 'Local' }).save();
        await new Task({ name: 'Synced' }).save({ containerUrl });

        const { models: tasks, loaded } = useModels(Task);

        await vi.waitFor(() => expect(allSpy).toHaveBeenCalled());

        // Act
        await bootTestingSync(Task, { default: containerUrl });
        await vi.waitFor(() => expect(loaded.value).toBe(true));

        readPaused.resolve();

        await after(20);

        // Assert
        expect(tasks.value.map(({ name }) => name)).toEqual(['Synced']);
    });

    it('Reads urls once when their documents change while booting', async () => {
        // Arrange
        const containerUrl = 'https://alice.example/tasks/';
        const task = await new Task({ name: 'Draft' }).save({ containerUrl });
        const { models: tasks, loaded } = useModels(Task, { only: [task.requireUrl()] });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        const storageReady = new PromisedValue<void>();
        const fromDocumentSpy = vi.spyOn(Task, 'fromDocument');

        // Act
        const boot = bootTestingSync(Task, { default: containerUrl }, { storageReady });

        await task.update({ name: 'Updated' });

        fromDocumentSpy.mockClear();
        storageReady.resolve();

        await boot;
        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Assert
        expect(fromDocumentSpy).toHaveBeenCalledOnce();
        expect(tasks.value.map(({ name }) => name)).toEqual(['Updated']);
    });

    it('Does not read models that were not requested when booting', async () => {
        // Arrange
        const allSpy = vi.spyOn(Task, 'all');

        trackModels(Task);

        // Act
        await bootTestingSync(Task, { default: 'https://alice.example/tasks/' });
        await after(20);

        // Assert
        expect(allSpy).not.toHaveBeenCalled();
    });

    it('Reads cleared models again when their containers change', async () => {
        // Arrange
        const containerUrl = 'https://alice.example/tasks/';
        const task = await new Task({ name: 'Synced' }).save({ containerUrl });

        await bootTestingSync(Task, { default: containerUrl });

        const all = useModels(Task);
        const only = useModels(Task, { only: [task.requireUrl()] });

        await vi.waitFor(() => expect(all.loaded.value && only.loaded.value).toBe(true));

        clearTrackedModels();

        // Act
        await invade(Sync, ['emit']).emit('onContainersUpdated', Task, [containerUrl]);

        // Assert
        for (const { models, loaded } of [all, only]) {
            expect(loaded.value).toBe(true);
            expect(models.value.map(({ name }) => name)).toEqual(['Synced']);
        }
    });

    it('Does not refresh models after syncing without updates', async () => {
        // Arrange
        await loadTrackedModels(Post);

        const session = await connectTestingSync([{ model: Post, registration: true }]);
        const refreshPosts = vi.spyOn(getTrackedModelsData(Post), 'refresh');

        // Act
        await syncDocuments(session, []);

        // Assert
        expect(refreshPosts).not.toHaveBeenCalled();
    });

    it('Refreshes registered models when their containers change', async () => {
        // Arrange
        await loadTrackedModels(Post);
        await loadTrackedModels(User);

        const session = await connectTestingSync([
            { model: Post, registration: true },
            { model: User, registration: false },
        ]);
        const refreshPosts = vi.spyOn(getTrackedModelsData(Post), 'refresh');
        const refreshUsers = vi.spyOn(getTrackedModelsData(User), 'refresh');

        // Act
        await invade(Sync, ['emit']).emit('onContainersUpdated', Post, ['https://alice.example/blog/']);

        // Assert
        expect(refreshPosts).toHaveBeenCalledOnce();
        expect(refreshUsers).not.toHaveBeenCalled();
        expect(session.connected).toBe(true);
    });

    it('Refreshes only documents updated while syncing', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Task);
        const first = await new Task({ name: 'First' }).save({ containerUrl });
        const second = await new Task({ name: 'Second' }).save({ containerUrl });

        await loadTrackedModels(Task);

        const refreshTasks = vi.spyOn(getTrackedModelsData(Task), 'refresh');
        const trackedSecond = getTrackedModelsData(Task).modelsMap.get(second.requireUrl());

        resetModelListeners();

        await (await Task.find(first.requireUrl()))?.update({ name: 'First (synced)' });
        await (await Task.find(second.requireUrl()))?.update({ name: 'Second (synced)' });

        // Act
        await syncDocuments(session, [urlRoute(first.requireUrl())]);

        // Assert
        const names = getTrackedModelsData(Task)
            .modelsMap.values()
            .map((task) => task.name)
            .sort();

        expect(names).toEqual(['First (synced)', 'Second']);
        expect(getTrackedModelsData(Task).modelsMap.get(second.requireUrl())).toBe(trackedSecond);
        expect(refreshTasks).not.toHaveBeenCalled();
    });

    it('Refreshes documents before syncs complete', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const task = await new Task({ name: 'Draft' }).save({ containerUrl: session.requireRemoteContainerUrl(Task) });

        setReactivityConfig({ syncRefreshInterval: 10 });

        await loadTrackedModels(Task);

        resetModelListeners();

        await (await Task.find(task.requireUrl()))?.update({ name: 'Draft (synced)' });

        // Act
        await invade(session, ['emit']).emit('onDocumentUpdated', urlRoute(task.requireUrl()));

        // Assert
        expect(getTrackedModelsData(Task).modelsMap.get(task.requireUrl())?.name).toEqual('Draft');
        await vi.waitFor(() =>
            expect(getTrackedModelsData(Task).modelsMap.get(task.requireUrl())?.name).toEqual('Draft (synced)'),
        );
    });

    it('Batches multiple document updates within one refresh interval', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Task);
        const first = await new Task({ name: 'First' }).save({ containerUrl });
        const second = await new Task({ name: 'Second' }).save({ containerUrl });

        setReactivityConfig({ syncRefreshInterval: 10 });

        await loadTrackedModels(Task);

        const refreshDocuments = vi.spyOn(getTrackedModelsData(Task), 'refreshDocuments');

        resetModelListeners();

        await (await Task.find(first.requireUrl()))?.update({ name: 'First (synced)' });
        await (await Task.find(second.requireUrl()))?.update({ name: 'Second (synced)' });

        const firstDocumentUrl = urlRoute(first.requireUrl());
        const secondDocumentUrl = urlRoute(second.requireUrl());
        const invadedSession = invade(session, ['emit']);

        // Act
        await invadedSession.emit('onDocumentUpdated', firstDocumentUrl);
        await invadedSession.emit('onDocumentUpdated', secondDocumentUrl);

        // Assert
        await vi.waitFor(() => expect(refreshDocuments).toHaveBeenCalledOnce());
        expect(refreshDocuments).toHaveBeenCalledWith([firstDocumentUrl, secondDocumentUrl]);
        expect(
            getTrackedModelsData(Task)
                .modelsMap.values()
                .map((task) => task.name)
                .sort(),
        ).toEqual(['First (synced)', 'Second (synced)']);
    });

    it('Removes models deleted while syncing', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Task);
        const first = await new Task({ name: 'First' }).save({ containerUrl });

        await new Task({ name: 'Second' }).save({ containerUrl });
        await loadTrackedModels(Task);

        resetModelListeners();

        await (await Task.find(first.requireUrl()))?.delete();

        // Act
        await syncDocuments(session, [urlRoute(first.requireUrl())]);

        // Assert
        expect(
            getTrackedModelsData(Task)
                .modelsMap.values()
                .map((task) => task.name),
        ).toEqual(['Second']);
    });

    it('Refreshes loaded relations in documents updated while syncing', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Book, registration: true }]);
        const book = await new Book({ title: 'Dune' }).save({ containerUrl: session.requireRemoteContainerUrl(Book) });
        const chapter = await book.relatedChapters.create({ name: 'Prologue' });

        await loadTrackedModels(Book);

        const [trackedBook] = getTrackedModelsData(Book).modelsMap.values();

        await trackedBook?.loadRelation('chapters');

        resetModelListeners();

        await (await chapter.static().find(chapter.requireUrl()))?.update({ name: 'Prologue (synced)' });

        // Act
        await syncDocuments(session, [urlRoute(chapter.requireUrl())]);

        // Assert
        const [refreshedBook] = getTrackedModelsData(Book).modelsMap.values();

        expect(refreshedBook).toBe(trackedBook);
        expect(refreshedBook?.chapters?.map(({ name }) => name)).toEqual(['Prologue (synced)']);
    });

    it('Refreshes container computed attributes without replacing models', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Shelf, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Shelf);
        const shelf = await new Shelf({ name: 'Books' }).save({ containerUrl });

        Item.defaultContainerUrl = containerUrl;
        await new Item({ name: 'Dune', shelfUrl: shelf.url }).save({ containerUrl });

        await loadTrackedModels(Shelf);

        const [trackedShelf] = getTrackedModelsData(Shelf).modelsMap.values();

        await trackedShelf?.getComputedAttribute('itemNames').updateValue({ refresh: true });

        expect(trackedShelf?.getComputedAttribute('itemNames').value).toEqual(['Dune']);

        resetModelListeners();

        const newItem = await new Item({ name: 'Emma', shelfUrl: shelf.url }).save({ containerUrl });

        // Act
        await syncDocuments(session, [urlRoute(newItem.requireUrl())]);

        // Assert
        expect(getTrackedModelsData(Shelf).modelsMap.values()[0]).toBe(trackedShelf);
        await vi.waitFor(() => expect(trackedShelf?.getComputedAttribute('itemNames').value).toEqual(['Dune', 'Emma']));
    });

    it('Keeps loaded relations when syncing models with computed attributes', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Shelf, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Shelf);
        const shelf = await new Shelf({ name: 'Books' }).save({ containerUrl });

        Item.defaultContainerUrl = containerUrl;
        await new Item({ name: 'Dune', shelfUrl: shelf.url }).save({ containerUrl });

        await loadTrackedModels(Shelf);

        const [trackedShelf] = getTrackedModelsData(Shelf).modelsMap.values();

        await trackedShelf?.loadRelation('items');
        await trackedShelf?.getComputedAttribute('itemNames').updateValue({ refresh: true });

        resetModelListeners();
        stopTrackingLocalChanges(Shelf);

        await (await Shelf.find(shelf.requireUrl()))?.update({ name: 'Books (synced)' });
        await new Item({ name: 'Emma', shelfUrl: shelf.url }).save({ containerUrl });

        // Act
        await syncDocuments(session, [urlRoute(shelf.requireUrl())]);

        // Assert
        const [refreshedShelf] = getTrackedModelsData(Shelf).modelsMap.values();

        expect(refreshedShelf?.name).toEqual('Books (synced)');
        await vi.waitFor(() =>
            expect(refreshedShelf?.getComputedAttribute('itemNames').value).toEqual(['Dune', 'Emma']),
        );
        expect(refreshedShelf?.isRelationLoaded('items')).toBe(true);
        expect(refreshedShelf?.items?.map(({ name }) => name)).toEqual(['Dune', 'Emma']);
    });

    it('Refreshes container computed attributes after reloading loaded relations', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Shelf, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Shelf);
        const shelf = await new Shelf({ name: 'Books' }).save({ containerUrl });

        Item.defaultContainerUrl = containerUrl;
        const item = await new Item({ name: 'Dune', shelfUrl: shelf.url }).save({ containerUrl });

        await loadTrackedModels(Shelf);

        const [trackedShelf] = getTrackedModelsData(Shelf).modelsMap.values();

        await trackedShelf?.loadRelation('items');
        await trackedShelf?.getComputedAttribute('itemNames').updateValue({ refresh: true });

        expect(trackedShelf?.getComputedAttribute('itemNames').value).toEqual(['Dune']);

        resetModelListeners();

        await (await Item.find(item.requireUrl()))?.update({ name: 'Dune Messiah' });

        // Act
        await syncDocuments(session, [urlRoute(item.requireUrl())]);

        // Assert
        expect(trackedShelf?.items?.map(({ name }) => name)).toEqual(['Dune Messiah']);
        await vi.waitFor(() => expect(trackedShelf?.getComputedAttribute('itemNames').value).toEqual(['Dune Messiah']));
    });

    it('Refreshes loaded relations when new related models are synced', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Book, registration: true }]);
        const featuredChapterUrl = `${Chapter.defaultContainerUrl}featured#it`;
        const book = await new Book({ title: 'Dune', featuredChapterUrl }).save({
            containerUrl: session.requireRemoteContainerUrl(Book),
        });

        await loadTrackedModels(Book);

        const [trackedBook] = getTrackedModelsData(Book).modelsMap.values();

        await trackedBook?.loadRelation('chapters');
        await trackedBook?.loadRelation('featuredChapter');

        expect(trackedBook?.chapters).toEqual([]);
        expect(trackedBook?.featuredChapter).toBeNull();

        resetModelListeners();

        const chapter = await new Chapter({
            url: featuredChapterUrl,
            name: 'Chapter 1',
            bookUrl: book.url,
        }).save({ containerUrl: Chapter.defaultContainerUrl });

        // Act
        await syncDocuments(session, [urlRoute(chapter.requireUrl())]);

        // Assert
        const [refreshedBook] = getTrackedModelsData(Book).modelsMap.values();

        expect(refreshedBook).toBe(trackedBook);
        expect(refreshedBook?.chapters?.map(({ name }) => name)).toEqual(['Chapter 1']);
        expect(refreshedBook?.featuredChapter?.name).toEqual('Chapter 1');
    });

    it('Refreshes nested relations declared in useModels', async () => {
        // Arrange
        class SyncedChapter extends Chapter {}

        bootModels({ SyncedChapter });

        const session = await connectTestingSync([{ model: Book, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Book);
        const featuredChapterUrl = `${Chapter.defaultContainerUrl}featured#it`;
        const book = await new Book({ title: 'Dune', featuredChapterUrl }).save({ containerUrl });

        await Chapter.create({ url: featuredChapterUrl, name: 'Prologue', bookUrl: book.url });

        const { models: books, loaded } = useModels(Book, {
            load: ['featuredChapter.book.chapters'],
        });
        const chapters = computed(() => books.value[0]?.featuredChapter?.book?.chapters.map(({ name }) => name).sort());

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(chapters.value).toEqual(['Prologue']);

        // Act - Create
        const syncedChapter = await SyncedChapter.create({
            url: `${Chapter.defaultContainerUrl}synced#it`,
            name: 'Synced',
            bookUrl: book.url,
        });

        await syncDocuments(session, [syncedChapter.requireDocumentUrl()]);

        // Assert - Create
        await vi.waitFor(() => expect(chapters.value).toEqual(['Prologue', 'Synced']));

        // Act - Update
        await syncedChapter.update({ name: 'Epilogue' });
        await syncDocuments(session, [syncedChapter.requireDocumentUrl()]);

        // Assert - Update
        await vi.waitFor(() => expect(chapters.value).toEqual(['Epilogue', 'Prologue']));

        // Act - Delete
        const documentUrl = syncedChapter.requireDocumentUrl();

        await syncedChapter.delete();
        await invade(session, ['emit']).emit('onDocumentDeleted', documentUrl);

        // Assert - Delete
        await vi.waitFor(() => expect(chapters.value).toEqual(['Prologue']));
    });

    it('Only reloads has-many relations for models matching the updated foreign key', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Book, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Book);
        const dune = await new Book({ title: 'Dune' }).save({ containerUrl });
        const emma = await new Book({ title: 'Emma' }).save({ containerUrl });

        await loadTrackedModels(Book);

        const trackedDune = getTrackedModelsData(Book).modelsMap.get(dune.requireUrl());
        const trackedEmma = getTrackedModelsData(Book).modelsMap.get(emma.requireUrl());

        await trackedDune?.loadRelation('chapters');
        await trackedEmma?.loadRelation('chapters');

        const reloadEmmaRelation = vi.spyOn(trackedEmma!, 'loadRelation');

        resetModelListeners();

        const chapter = await new Chapter({
            name: 'Chapter 1',
            bookUrl: dune.url,
        }).save({ containerUrl: Chapter.defaultContainerUrl });

        // Act
        await syncDocuments(session, [urlRoute(chapter.requireUrl())]);

        // Assert
        expect(trackedDune?.chapters?.map(({ name }) => name)).toEqual(['Chapter 1']);
        expect(reloadEmmaRelation).not.toHaveBeenCalled();
    });

    it('Lets other tasks run while refreshing many models', async () => {
        // Arrange
        vi.stubGlobal('scheduler', { yield: () => after({ ms: 0 }) });

        const session = await connectTestingSync([{ model: Book, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Book);

        for (let index = 0; index < 10; index++) {
            await new Book({ title: `Book ${index}` }).save({ containerUrl });
        }

        await loadTrackedModels(Book);

        const refreshed = new Set<string>();
        let refreshedBeforeTask: number | null = null;

        for (const book of getTrackedModelsData(Book).modelsMap.values()) {
            await book.loadRelation('chapters');

            const relation = book.getRelation('chapters');
            const getLoadedModels = relation.getLoadedModels.bind(relation);

            vi.spyOn(relation, 'getLoadedModels').mockImplementation(() => {
                if (refreshed.size === 0) {
                    setTimeout(() => (refreshedBeforeTask = refreshed.size));
                }

                refreshed.add(book.url);
                blockThread(5);

                return getLoadedModels();
            });
        }

        // Act
        await syncDocuments(session, [`${Chapter.defaultContainerUrl}other`]);

        // Assert
        expect(refreshed.size).toBe(10);
        expect(refreshedBeforeTask).toBeGreaterThan(0);
        expect(refreshedBeforeTask).toBeLessThan(10);
    });

    it('Refreshes relations that changed between updates in the same sync', async () => {
        // Arrange
        class SyncedChapter extends Chapter {}

        bootModels({ SyncedChapter });

        const session = await connectTestingSync([{ model: Book, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Book);
        const dune = await new Book({ title: 'Dune' }).save({ containerUrl });
        const emma = await new Book({ title: 'Emma' }).save({ containerUrl });

        await loadTrackedModels(Book);

        const getBook = (url: string | undefined) => getTrackedModelsData(Book).modelsMap.get(url as string);
        const getChapters = (url: string | undefined) => getBook(url)?.chapters?.map(({ name }) => name);
        const syncChapter = async (name: string, bookUrl: string | undefined) => {
            const url = `${Chapter.defaultContainerUrl}${name.toLowerCase()}#it`;
            const chapter = await SyncedChapter.create({ url, name, bookUrl });

            await syncDocuments(session, [chapter.requireDocumentUrl()]);

            return chapter;
        };

        await getBook(dune.url)?.loadRelation('chapters');

        // Act & Assert - Initial update
        const chapter = await syncChapter('Arrakis', dune.url);

        expect(getChapters(dune.url)).toEqual(['Arrakis']);

        // Act & Assert - Relation loaded while syncing
        await getBook(emma.url)?.loadRelation('chapters');
        await syncChapter('Highbury', emma.url);

        expect(getChapters(emma.url)).toEqual(['Highbury']);

        // Act & Assert - Model added while syncing
        const ulysses = await new Book({ title: 'Ulysses' }).save({ containerUrl });

        await getBook(ulysses.url)?.loadRelation('chapters');
        await syncChapter('Telemachus', ulysses.url);

        expect(getChapters(ulysses.url)).toEqual(['Telemachus']);

        // Act & Assert - Related model moved while syncing
        await chapter.update({ bookUrl: emma.url });
        await syncDocuments(session, [chapter.requireDocumentUrl()]);

        expect(getChapters(dune.url)).toEqual([]);
        expect(getChapters(emma.url)?.sort()).toEqual(['Arrakis', 'Highbury']);
    });

    it('Does not check relations in other models from the same container', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Book, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Book);
        const dune = await new Book({ title: 'Dune' }).save({ containerUrl });
        const emma = await new Book({ title: 'Emma' }).save({ containerUrl });

        await loadTrackedModels(Book);
        await getTrackedModelsData(Book).modelsMap.get(emma.requireUrl())?.loadRelation('chapters');

        const affectRelation = vi.spyOn(UpdatedDocuments.prototype, 'affectRelation');

        // Act
        await syncDocuments(session, [dune.requireDocumentUrl()]);

        // Assert
        expect(affectRelation).not.toHaveBeenCalled();
    });

    it('Refreshes relations when other models cannot be indexed', async () => {
        // Arrange
        class SyncedChapter extends Chapter {}

        bootModels({ SyncedChapter });

        const reportError = vi.fn();
        const error = new Error('Broken model');
        const session = await connectTestingSync([{ model: Book, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Book);

        setReactivityConfig({ reportError });

        await new Book({ title: 'Broken' }).save({ containerUrl });
        await new Book({ title: 'Dune' }).save({ containerUrl });
        await loadTrackedModels(Book);

        const books = Array.from(getTrackedModelsData(Book).modelsMap.values());
        const broken = books.find(({ title }) => title === 'Broken');
        const dune = books.find(({ title }) => title === 'Dune');

        await dune?.loadRelation('chapters');

        vi.spyOn(toRaw(broken!), 'isRelationLoaded').mockImplementation(() => {
            throw error;
        });

        const chapter = await SyncedChapter.create({
            url: `${Chapter.defaultContainerUrl}arrakis#it`,
            name: 'Arrakis',
            bookUrl: dune?.url,
        });

        // Act
        await syncDocuments(session, [chapter.requireDocumentUrl()]);

        // Assert
        expect(reportError).toHaveBeenCalledWith(error);
        expect(dune?.chapters?.map(({ name }) => name)).toEqual(['Arrakis']);
    });

    it('Refreshes relations using numeric keys', async () => {
        // Arrange
        class AgeGroup extends defineSchema({
            fields: { age: z.number() },
            relations: {
                users: new SchemaHasRelationDefinition('User', HasManyRelation, { foreignKey: 'age', localKey: 'age' }),
            },
        }) {}

        class SyncedUser extends User {}

        bootModels({ AgeGroup, SyncedUser });

        const session = await connectTestingSync([{ model: AgeGroup, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(AgeGroup);
        const { url } = await new AgeGroup({ age: 42 }).save({ containerUrl });

        await loadTrackedModels(AgeGroup);

        const ageGroup = getTrackedModelsData(AgeGroup).modelsMap.get(url as string);

        await ageGroup?.loadRelation('users');

        const user = await SyncedUser.create({ url: `${User.defaultContainerUrl}alice#it`, name: 'Alice', age: 42 });

        // Act
        await syncDocuments(session, [user.requireDocumentUrl()]);

        // Assert
        expect(ageGroup?.getRelation('users').getLoadedModels()).toHaveLength(1);
    });

    it('Removes models when their updated documents are invalid', async () => {
        // Arrange
        const reportError = vi.fn();
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Task);
        const task = await new Task({ name: 'Draft' }).save({ containerUrl });

        await new Task({ name: 'Other' }).save({ containerUrl });

        const { models: tasks, loaded, error } = useModels(Task);

        setReactivityConfig({ reportError });

        await vi.waitFor(() => expect(tasks.value).toHaveLength(2));

        const only = useModels(Task, { only: [task.requireUrl()] });

        await vi.waitFor(() => expect(only.loaded.value).toBe(true));

        const documentUrl = task.requireDocumentUrl();
        const validDocument = await removeNameFromDocument(task);

        // Act - Invalid
        await syncDocuments(session, [documentUrl]);

        // Assert
        expect(tasks.value.map(({ name }) => name)).toEqual(['Other']);
        expect(loaded.value).toBe(true);
        expect(error.value).toBeNull();
        expect(reportError).toHaveBeenCalledOnce();
        expect(only.models.value).toEqual([]);
        expect(only.loading.value).toBe(false);
        expect(only.loaded.value).toBe(false);
        expect(only.error.value).toBe(reportError.mock.calls[0]?.[0]);

        // Act - Fixed
        await replaceDocument(documentUrl, validDocument.getQuads());
        await syncDocuments(session, [documentUrl]);

        // Assert
        expect(only.models.value.map(({ name }) => name)).toEqual(['Draft']);
        expect(only.loaded.value).toBe(true);
        expect(only.error.value).toBeNull();
    });

    it('Refreshes models read using their urls', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const task = await new Task({ name: 'Draft' }).save({ containerUrl: session.requireRemoteContainerUrl(Task) });
        const urls = ref([task.requireUrl()]);
        const { models: tasks, loaded } = useModels(Task, { only: urls });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        resetModelListeners();

        // Act - Update
        await (await Task.find(task.requireUrl()))?.update({ name: 'Synced' });
        await syncDocuments(session, [task.requireDocumentUrl()]);

        // Assert
        expect(tasks.value.map(({ name }) => name)).toEqual(['Synced']);
        expect(getTrackedModelsData(Task).loaded.value).toBe(false);

        // Act - Update while the url isn't used
        urls.value = [];

        await (await Task.find(task.requireUrl()))?.update({ name: 'Synced again' });
        await syncDocuments(session, [task.requireDocumentUrl()]);

        urls.value = [task.requireUrl()];

        // Assert
        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(tasks.value.map(({ name }) => name)).toEqual(['Synced again']);
    });

    it('Reads urls without models again after their documents are synced', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const task = new Task({ url: 'https://alice.example/other/synced#it', name: 'Synced' });
        const urls = ref([task.requireUrl()]);
        const { models: tasks, loaded } = useModels(Task, { only: urls });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(tasks.value).toEqual([]);

        urls.value = [];
        resetModelListeners();

        await task.save();
        await syncDocuments(session, [task.requireDocumentUrl()]);

        // Act
        urls.value = [task.requireUrl()];

        // Assert
        await vi.waitFor(() => expect(tasks.value.map(({ name }) => name)).toEqual(['Synced']));
    });

    it('Does not restore models deleted while reading a collection', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const task = await new Task({ name: 'Draft' }).save({ containerUrl: session.requireRemoteContainerUrl(Task) });
        const read = pauseNextRead('readDocuments');
        const { models: tasks, loaded } = useModels(Task);

        await read.started;

        // Act
        await requireEngine().deleteDocument(task.requireDocumentUrl());
        await invade(session, ['emit']).emit('onDocumentDeleted', task.requireDocumentUrl());

        read.resume();

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Assert
        expect(tasks.value).toEqual([]);
    });

    it('Keeps local updates saved while reading synced documents', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const task = await new Task({ name: 'Draft' }).save({ containerUrl: session.requireRemoteContainerUrl(Task) });
        const { models: tasks, loaded } = useModels(Task);

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        const read = pauseNextRead('readDocument');

        // Act
        const sync = syncDocuments(session, [task.requireDocumentUrl()]);

        await read.started;
        await (await Task.find(task.requireUrl()))?.update({ name: 'Local' });

        read.resume();

        await sync;

        // Assert
        expect(tasks.value.map(({ name }) => name)).toEqual(['Local']);
        expect(toRaw(tasks.value[0])?.isDirty()).toBe(false);
    });

    it('Leaves out updated documents that cannot be read from the engine', async () => {
        // Arrange
        const reportError = vi.fn();
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Task);
        const task = await new Task({ name: 'Draft' }).save({ containerUrl });
        const engineError = new Error('Storage error');

        await new Task({ name: 'Other' }).save({ containerUrl });

        const { models: tasks, loaded, error } = useModels(Task);

        setReactivityConfig({ reportError });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        vi.spyOn(requireEngine(), 'readDocument').mockRejectedValueOnce(engineError);

        // Act
        await syncDocuments(session, [task.requireDocumentUrl()]);

        // Assert
        expect(tasks.value.map(({ name }) => name)).toEqual(['Other']);
        expect(loaded.value).toBe(true);
        expect(error.value).toBeNull();
        expect(reportError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ cause: engineError }));
    });

    it('Ignores container URLs and untracked instances in updated documents', async () => {
        // Arrange
        const sharedDocumentUrl = 'https://alice.example/users/shared';
        const alice = await new User({ url: `${sharedDocumentUrl}#alice`, name: 'Alice', age: 23 }).save();

        await bootTestingSync(User, {
            default: 'https://alice.example/people/',
            instances: [alice.requireUrl()],
        });

        const session = await Sync.connect({
            profileManager: {
                getProfile: () => ({
                    webId: 'https://alice.example/profile/card#me',
                    shallow: false,
                    unauthorizedDocumentUrls: [],
                    unreadableDocumentUrls: [],
                    missingDocumentUrls: [],
                    publicTypeIndexUrls: [],
                    privateTypeIndexUrls: [],
                    storageUrls: ['https://alice.example/'],
                    writableProfileUrl: 'https://alice.example/profile/card',
                }),
            },
            networkConnectionManager: { isOnline: () => true },
            resumeSetupOnConnect: false,
            autoPush: false,
        });

        await loadTrackedModels(User);
        resetModelListeners();

        await new User({ url: `${sharedDocumentUrl}#stranger`, name: 'Stranger', age: 40 }).save();

        const readDocument = vi.spyOn(requireEngine(), 'readDocument');

        // Act
        await syncDocuments(session, ['https://alice.example/people/', sharedDocumentUrl]);

        // Assert
        expect(readDocument).toHaveBeenCalledTimes(1);
        expect(readDocument).toHaveBeenCalledWith(sharedDocumentUrl);
        expect(
            getTrackedModelsData(User)
                .modelsMap.values()
                .map((user) => user.name),
        ).toEqual(['Alice']);
    });

    it('Loads computed attributes for new models added while syncing', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Shelf, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Shelf);

        Item.defaultContainerUrl = containerUrl;
        await loadTrackedModels(Shelf);

        resetModelListeners();

        const shelf = await new Shelf({ name: 'Books' }).save({ containerUrl });

        await new Item({ name: 'Dune', shelfUrl: shelf.url }).save({ containerUrl });

        // Act
        await syncDocuments(session, [urlRoute(shelf.requireUrl())]);

        // Assert
        const [syncedShelf] = getTrackedModelsData(Shelf).modelsMap.values();

        expect(syncedShelf?.name).toEqual('Books');
        expect(syncedShelf?.getComputedAttribute('itemCount').value).toEqual(1);
        expect(syncedShelf?.getComputedAttribute('itemNames').value).toEqual(['Dune']);
    });

    it('Continues refreshing remaining models when one model class fails', async () => {
        // Arrange
        const reportError = vi.fn();
        const session = await connectTestingSync([
            { model: Post, registration: true },
            { model: Task, registration: true },
        ]);
        const task = await new Task({ name: 'Draft' }).save({ containerUrl: session.requireRemoteContainerUrl(Task) });

        setReactivityConfig({ reportError });
        await loadTrackedModels(Post);
        await loadTrackedModels(Task);

        vi.spyOn(getTrackedModelsData(Post), 'refreshDocuments').mockRejectedValueOnce(new Error('Refresh failed'));

        resetModelListeners();

        await (await Task.find(task.requireUrl()))?.update({ name: 'Draft (synced)' });

        // Act
        await syncDocuments(session, [urlRoute(task.requireUrl())]);

        // Assert
        expect(reportError).toHaveBeenCalledOnce();
        expect(getTrackedModelsData(Task).modelsMap.get(task.requireUrl())?.name).toEqual('Draft (synced)');
    });

    it('Reads depth from static sync declaration', () => {
        // Arrange
        class DeepTask extends Model {
            public static override sync = { depth: 2 };
        }

        // Act
        trackModels(DeepTask);

        // Assert
        expect(getTrackedModelsData(DeepTask).depth).toBe(2);
    });

    it('Refreshes tracked models immediately when onDocumentDeleted fires', async () => {
        // Arrange
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Task);
        const first = await new Task({ name: 'First' }).save({ containerUrl });

        await new Task({ name: 'Second' }).save({ containerUrl });
        await loadTrackedModels(Task);

        resetModelListeners();

        await (await Task.find(first.requireUrl()))?.delete();

        // Act
        await invade(session, ['emit']).emit('onDocumentDeleted', urlRoute(first.requireUrl()));

        // Assert
        expect(
            getTrackedModelsData(Task)
                .modelsMap.values()
                .map((task) => task.name),
        ).toEqual(['Second']);
    });

    function blockThread(ms: number): void {
        const startedAt = performance.now();

        while (performance.now() - startedAt < ms);
    }

    function pauseNextRead(method: 'readDocument' | 'readDocuments') {
        const engine = requireEngine();
        const originalRead = engine[method].bind(engine) as (...args: unknown[]) => Promise<never>;
        const started = new PromisedValue<void>();
        const paused = new PromisedValue<void>();

        vi.spyOn(engine, method).mockImplementationOnce(async (...args: unknown[]) => {
            const result = await originalRead(...args);

            started.resolve();

            await paused;

            return result;
        });

        return { started, resume: () => paused.resolve() };
    }

    async function syncDocuments(session: SyncSession, documentUrls: string[]): Promise<void> {
        const invadedSession = invade(session, ['emit']);

        for (const url of documentUrls) {
            await ComputedAttributesCache.invalidate({ documentUrls: [url] });
            await invadedSession.emit('onDocumentUpdated', url);
        }

        await invadedSession.emit('onSyncCompleted', {
            cancelled: false,
            error: null,
            registrationError: null,
            failures: null,
        });
    }
});
