import { getTrackedModelsData, getTrackedUrls } from '@aerogel/reactivity/internals/tracking';
import { setReactivityConfig } from '@aerogel/reactivity/lib/config';
import { loadTrackedModels, resetReactiveState, trackModels } from '@aerogel/reactivity/lib/tracking';
import Book from '@aerogel/reactivity/testing/stubs/models/Book';
import Chapter from '@aerogel/reactivity/testing/stubs/models/Chapter';
import Item from '@aerogel/reactivity/testing/stubs/models/Item';
import Post from '@aerogel/reactivity/testing/stubs/models/Post';
import Shelf from '@aerogel/reactivity/testing/stubs/models/Shelf';
import Task from '@aerogel/reactivity/testing/stubs/models/Task';
import User from '@aerogel/reactivity/testing/stubs/models/User';
import { bootTestingSync, connectTestingSync } from '@aerogel/reactivity/testing/sync';
import { invade, urlRoute } from '@noeldemartin/utils';
import {
    ComputedAttributesCache,
    Model,
    Sync,
    requireEngine,
    resetModelListeners,
    stopTrackingLocalChanges,
} from 'soukai-bis';
import type { SyncSession } from 'soukai-bis';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

describe('Sync', () => {
    beforeEach(() => {
        resetReactiveState();
    });

    it('Discovers models in synced containers', async () => {
        // Act
        const session = await connectTestingSync([{ model: Post, registration: true }]);

        // Assert
        expect(getTrackedUrls(Post)).toEqual([session.requireRemoteContainerUrl(Post)]);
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

    it('Preserves tracked models when reading an updated document fails', async () => {
        // Arrange
        const reportError = vi.fn();
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const task = await new Task({ name: 'Draft' }).save({ containerUrl: session.requireRemoteContainerUrl(Task) });
        const documentUrl = urlRoute(task.requireUrl());

        setReactivityConfig({ reportError });
        await loadTrackedModels(Task);

        vi.spyOn(requireEngine(), 'readDocument').mockRejectedValueOnce(new Error('Storage error'));

        // Act
        await syncDocuments(session, [documentUrl]);

        // Assert
        expect(reportError).toHaveBeenCalledOnce();
        expect(getTrackedModelsData(Task).modelsMap.get(task.requireUrl())?.name).toEqual('Draft');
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
