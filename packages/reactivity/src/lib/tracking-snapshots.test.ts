import { config } from '@aerogel/reactivity/internals/config';
import { setErrorReporter, setIndexedDBSnapshotsEnabled, setModelsWorkerLoader } from '@aerogel/reactivity/lib/config';
import type { ModelsWorker } from '@aerogel/reactivity/lib/config';
import { getTrackedModels, loadTrackedModels, resetReactiveState } from '@aerogel/reactivity/lib/tracking';
import Book from '@aerogel/reactivity/testing/stubs/models/Book';
import Task from '@aerogel/reactivity/testing/stubs/models/Task';
import User from '@aerogel/reactivity/testing/stubs/models/User';
import { connectTestingSync } from '@aerogel/reactivity/testing/sync';
import { invade, urlRoute } from '@noeldemartin/utils';
import {
    DocumentNotFoundError,
    IndexedDBEngine,
    getModelSnapshotKey,
    resetModelListeners,
    setEngine,
} from 'soukai-bis';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

describe('Tracking snapshots', () => {
    const defaultReportError = config.reportError;
    let engine: IndexedDBEngine;

    beforeEach(async () => {
        config.createModelsWorker = null;
        setErrorReporter(defaultReportError);
        resetReactiveState();

        engine = new IndexedDBEngine();

        await engine.clear();
        setEngine(engine);
        setIndexedDBSnapshotsEnabled(true);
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

    it('Clears existing snapshots once and skips snapshot reads/writes when disabled', async () => {
        // Arrange
        await User.create({ name: 'Alice', age: 23 });

        const writeSnapshots = vi.spyOn(engine, 'writeSnapshots');

        await loadTrackedModels(User);
        await vi.waitFor(() => expect(writeSnapshots).toHaveBeenCalledTimes(1));

        resetReactiveState();
        writeSnapshots.mockClear();
        setIndexedDBSnapshotsEnabled(false);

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
        setIndexedDBSnapshotsEnabled(false);

        const session = await connectTestingSync([{ model: Task, registration: true }]);
        const task = await new Task({ name: 'Draft' }).save({ containerUrl: session.requireRemoteContainerUrl(Task) });

        await loadTrackedModels(Task);
        resetModelListeners();

        await (await Task.find(task.requireUrl()))?.update({ name: 'Draft (synced)' });

        const writeSnapshots = vi.spyOn(engine, 'writeSnapshots');
        const invadedSession = invade(session, ['emit']);

        // Act
        await invadedSession.emit('onDocumentUpdated', urlRoute(task.requireUrl()));
        await invadedSession.emit('onSyncCompleted', { cancelled: false, error: null });

        // Assert
        expect(writeSnapshots).not.toHaveBeenCalled();
        expect(getTrackedModels(Task).map(({ name }) => name)).toEqual(['Draft (synced)']);

        const stored = await engine.readSnapshots(getModelSnapshotKey(Task), session.requireRemoteContainerUrl(Task));

        expect(stored.snapshots).toEqual({});
    });

    it('Reports missing documents on initial snapshot load', async () => {
        // Arrange
        const reportError = vi.fn();
        const missingUrl = `${User.defaultContainerUrl}missing`;

        setErrorReporter(reportError);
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
        setModelsWorkerLoader(() => worker);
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
