import { useModels } from '@aerogel/reactivity/composables/useModels';
import { setReactivityConfig } from '@aerogel/reactivity/lib/config';
import type { ModelsWorker } from '@aerogel/reactivity/lib/config';
import { getTrackedModels, loadTrackedModels, resetReactiveState } from '@aerogel/reactivity/lib/tracking';
import Book from '@aerogel/reactivity/testing/stubs/models/Book';
import Item from '@aerogel/reactivity/testing/stubs/models/Item';
import Shelf from '@aerogel/reactivity/testing/stubs/models/Shelf';
import Task from '@aerogel/reactivity/testing/stubs/models/Task';
import User from '@aerogel/reactivity/testing/stubs/models/User';
import { connectTestingSync } from '@aerogel/reactivity/testing/sync';
import { invade, objectWithout, urlParentDirectory, urlRoute } from '@noeldemartin/utils';
import type { SerializedModel } from 'soukai-bis';
import {
    ComputedAttributesCache,
    DocumentNotFoundError,
    IndexedDBEngine,
    getModelSnapshotKey,
    resetModelListeners,
    setEngine,
} from 'soukai-bis';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

describe('Tracking snapshots', () => {
    let engine: IndexedDBEngine;

    beforeEach(async () => {
        engine = new IndexedDBEngine();

        await engine.clear();
        setEngine(engine);
    });

    it('Writes snapshots on cold load and hydrates them on subsequent loads', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });
        await User.create({ name: 'Bob', age: 30 });

        const writeSnapshots = vi.spyOn(engine, 'writeSnapshots');

        // Act
        await loadTrackedModels(User);
        await vi.waitFor(() => expect(writeSnapshots).toHaveBeenCalledTimes(1));

        resetReactiveState();

        const readDocument = vi.spyOn(engine, 'readDocument');

        await loadTrackedModels(User);

        // Assert
        expect(readDocument).not.toHaveBeenCalled();
        expect(
            getTrackedModels(User)
                .map((user) => user.name)
                .sort(),
        ).toEqual(['Alice', 'Bob']);
    });

    it('Merges hydrated snapshots with missing documents', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });

        const writeSnapshots = vi.spyOn(engine, 'writeSnapshots');

        await loadTrackedModels(User);
        await vi.waitFor(() => expect(writeSnapshots).toHaveBeenCalledTimes(1));

        resetReactiveState();
        writeSnapshots.mockClear();

        const bob = await User.create({ name: 'Bob', age: 30 });
        const readDocument = vi.spyOn(engine, 'readDocument');

        // Act
        await loadTrackedModels(User);
        await vi.waitFor(() => expect(writeSnapshots).toHaveBeenCalledTimes(1));

        // Assert
        expect(readDocument).toHaveBeenCalledTimes(1);
        expect(readDocument).toHaveBeenCalledWith(bob.getDocumentUrl());
        expect(
            getTrackedModels(User)
                .map((user) => user.name)
                .sort(),
        ).toEqual(['Alice', 'Bob']);
    });

    it('Loads documents when snapshot computed attributes are missing from the cache', async () => {
        // Arrange
        const shelf = await Shelf.create({ name: 'Books' });

        await Item.create({ name: 'Dune', shelfUrl: shelf.url });

        const writeSnapshots = vi.spyOn(engine, 'writeSnapshots');

        await loadTrackedModels(Shelf);
        await vi.waitFor(() => expect(writeSnapshots).toHaveBeenCalledTimes(1));

        const snapshotKey = getModelSnapshotKey(Shelf);
        const shelfDocumentUrl = shelf.requireDocumentUrl();
        const { snapshots } = await engine.readSnapshots(snapshotKey, urlParentDirectory(shelfDocumentUrl) ?? '');
        const snapshot = snapshots[shelfDocumentUrl] as SerializedModel[];

        await engine.writeSnapshots(snapshotKey, [
            {
                document: await engine.readDocument(shelfDocumentUrl),
                data: snapshot.map((model) => ({
                    ...model,
                    nodes: model.nodes.map((node) => objectWithout(node, ['computed'])),
                })),
            },
        ]);
        await ComputedAttributesCache.clear();

        resetReactiveState();

        const readDocument = vi.spyOn(engine, 'readDocument');

        // Act
        await loadTrackedModels(Shelf);

        // Assert
        expect(readDocument).toHaveBeenCalledWith(shelfDocumentUrl);
        expect(getTrackedModels(Shelf)[0]?.itemCount.value).toEqual(1);
    });

    it('Clears existing snapshots once and skips snapshot reads/writes when disabled', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });

        const writeSnapshots = vi.spyOn(engine, 'writeSnapshots');

        await loadTrackedModels(User);
        await vi.waitFor(() => expect(writeSnapshots).toHaveBeenCalledTimes(1));

        resetReactiveState();
        writeSnapshots.mockClear();
        setReactivityConfig({ indexedDBSnapshotsEnabled: false });

        const clearSnapshots = vi.spyOn(engine, 'clearSnapshots');
        const readSnapshots = vi.spyOn(engine, 'readSnapshots');

        // Act
        await loadTrackedModels(User);
        await loadTrackedModels(Book);

        // Assert
        expect(clearSnapshots).toHaveBeenCalledTimes(1);
        expect(readSnapshots).not.toHaveBeenCalled();
        expect(writeSnapshots).not.toHaveBeenCalled();

        const stored = await engine.readSnapshots(getModelSnapshotKey(User), User.defaultContainerUrl);

        expect(stored.snapshots).toEqual({});
    });

    it('Skips snapshot writes when syncing documents with snapshots disabled', async () => {
        // Arrange
        setReactivityConfig({ indexedDBSnapshotsEnabled: false });

        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const task = await new Task({ name: 'Draft' }).save({ containerUrl: session.requireRemoteContainerUrl(Task) });

        await loadTrackedModels(Task);
        resetModelListeners();

        await (await Task.find(task.requireUrl()))?.update({ name: 'Draft (synced)' });

        const writeSnapshots = vi.spyOn(engine, 'writeSnapshots');
        const invadedSession = invade(session, ['emit']);

        // Act
        await invadedSession.emit('onDocumentUpdated', urlRoute(task.requireUrl()));
        await invadedSession.emit('onSyncCompleted', {
            cancelled: false,
            error: null,
            registrationError: null,
            failures: null,
        });

        // Assert
        expect(writeSnapshots).not.toHaveBeenCalled();
        expect(getTrackedModels(Task).map(({ name }) => name)).toEqual(['Draft (synced)']);

        const stored = await engine.readSnapshots(getModelSnapshotKey(Task), session.requireRemoteContainerUrl(Task));

        expect(stored.snapshots).toEqual({});
    });

    it('Leaves out unreadable documents when loading and syncing', async () => {
        // Arrange
        const reportError = vi.fn();
        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const containerUrl = session.requireRemoteContainerUrl(Task);
        const task = await new Task({ name: 'Unreadable' }).save({ containerUrl });
        const originalReadDocument = engine.readDocument.bind(engine);

        await new Task({ name: 'Readable' }).save({ containerUrl });

        setReactivityConfig({ reportError });

        const readDocument = vi.spyOn(engine, 'readDocument').mockImplementation(async (url) => {
            if (url === task.requireDocumentUrl()) {
                throw new Error('Storage error');
            }

            return originalReadDocument(url);
        });

        // Act - Load
        const { models: tasks, status } = useModels(Task);

        await vi.waitFor(() => expect(status.value).toBe('success'));

        // Assert - Load
        expect(tasks.value.map(({ name }) => name)).toEqual(['Readable']);
        expect(reportError).toHaveBeenCalledOnce();

        // Act - Sync
        readDocument.mockClear();

        await invade(session, ['emit']).emit('onDocumentDeleted', task.requireDocumentUrl());

        // Assert - Sync
        expect(readDocument).toHaveBeenCalledWith(task.requireDocumentUrl());
        expect(status.value).toBe('success');
        expect(tasks.value.map(({ name }) => name)).toEqual(['Readable']);
        expect(reportError).toHaveBeenCalledTimes(2);
    });

    it('Reports missing documents on initial snapshot load', async () => {
        // Arrange
        const reportError = vi.fn();
        const missingUrl = `${User.defaultContainerUrl}missing`;

        setReactivityConfig({ reportError });
        vi.spyOn(engine, 'readSnapshots').mockResolvedValue({
            snapshots: {},
            missingDocumentUrls: [missingUrl],
        });

        // Act
        await loadTrackedModels(User);

        // Assert
        const [error] = reportError.mock.calls[0] ?? [];

        expect(reportError).toHaveBeenCalledOnce();
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).cause).toBeInstanceOf(DocumentNotFoundError);
    });

    it('Delegates to the models worker with snapshots enabled when many documents are missing', async () => {
        // Arrange
        const alice = await User.create({ name: 'Alice', age: 23 });
        const missingDocumentUrls = Array.from({ length: 100 }, (_, index) => `${User.defaultContainerUrl}${index}`);
        const loadModels = vi.fn(async function* () {
            yield [alice];
        });
        const worker: ModelsWorker = {
            terminated: false,
            loadModels: loadModels as ModelsWorker['loadModels'],
            terminate: vi.fn(),
        };

        vi.stubGlobal('Worker', class {});
        setReactivityConfig({ createModelsWorker: () => worker });
        vi.spyOn(engine, 'readSnapshots').mockResolvedValue({ snapshots: {}, missingDocumentUrls });
        vi.spyOn(engine, 'countDocuments').mockResolvedValue(missingDocumentUrls.length);

        // Act
        await loadTrackedModels(User);

        // Assert
        expect(loadModels).toHaveBeenCalledTimes(1);
        expect(loadModels).toHaveBeenCalledWith(
            User,
            expect.objectContaining({ containerUrl: User.defaultContainerUrl, snapshots: true }),
        );
        expect(getTrackedModels(User).map((user) => user.name)).toEqual(['Alice']);
    });
});
