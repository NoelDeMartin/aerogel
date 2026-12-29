import { createRpcEndpoint } from '@aerogel/core/workers-rpc';
import type { RpcMethods, RpcPort } from '@aerogel/core/workers-rpc';
import { soukaiErrorSerializer } from '@aerogel/plugin-solid';
import { PromisedValue } from '@noeldemartin/utils';
import { DocumentNotFoundError } from 'soukai-bis';
import type { JobProgressSnapshot, SyncJobRunnerContext, SyncJobRunnerResult } from 'soukai-bis';
import { describe, expect, it, vi } from 'vite-plus/test';

import type { SyncWorkerMainMethods } from './SyncWorker';
import FakeWorker from './testing/stubs/FakeWorker';
import TestSyncWorker from './testing/stubs/TestSyncWorker';

describe('SyncWorker', () => {
    const completedResult: SyncJobRunnerResult = { cancelled: false, syncedDocumentUrls: [], syncedFileUrls: [] };

    it('forwards worker calls to the job context', async () => {
        // Arrange
        const snapshot: JobProgressSnapshot = {
            progress: 0.5,
            count: { completed: 1, total: 2 },
            stalled: { reason: 'rate-limited', retryAt: new Date(Date.now() + 10_000) },
        };
        const { syncWorker } = setup(async (jobId, main) => {
            await main.call('updateProgress', jobId, snapshot);
            await main.call('emit', jobId, { event: 'onDocumentUpdated', url: 'https://pod.example/one' });

            return completedResult;
        });
        const context = createContext(new AbortController().signal);

        // Act
        const result = await syncWorker.run(context);

        // Assert
        expect(result).toEqual(completedResult);
        expect(context.updateProgress).toHaveBeenCalledWith(snapshot);
        expect(context.emit).toHaveBeenCalledWith('onDocumentUpdated', 'https://pod.example/one');
    });

    it('does not send jobs aborted while booting', async () => {
        // Arrange
        const { syncWorker, methods } = setup(async () => completedResult);
        const controller = new AbortController();

        // Act
        const run = syncWorker.run(createContext(controller.signal));

        controller.abort();

        const result = await run;

        // Assert
        expect(result.cancelled).toBe(true);
        expect(methods.runJob).not.toHaveBeenCalled();
    });

    it('cancels running jobs', async () => {
        // Arrange
        const response = new PromisedValue<SyncJobRunnerResult>();
        const { syncWorker, methods } = setup(() => response);
        const controller = new AbortController();

        methods.cancelJob.mockImplementation(() => response.resolve({ ...completedResult, cancelled: true }));

        // Act
        const run = syncWorker.run(createContext(controller.signal));

        await vi.waitFor(() => expect(methods.runJob).toHaveBeenCalled());

        controller.abort();

        const result = await run;

        // Assert
        expect(result.cancelled).toBe(true);
        expect(methods.cancelJob).toHaveBeenCalledWith(methods.runJob.mock.calls[0]?.[0]);
    });

    it('only fails the job if the worker crashes while cancelling', async () => {
        // Arrange
        const { syncWorker, worker, methods } = setup(() => new Promise(() => {}));
        const controller = new AbortController();

        methods.cancelJob.mockReturnValue(new Promise(() => {}));

        // Act
        const run = syncWorker.run(createContext(controller.signal));

        await vi.waitFor(() => expect(methods.runJob).toHaveBeenCalled());

        controller.abort();
        worker.dispatchEvent(Object.assign(new Event('error'), { message: 'Out of memory' }));

        // Assert
        await expect(run).rejects.toThrow('Out of memory');
        expect(worker.terminate).toHaveBeenCalledOnce();
    });

    it('restores error classes from failed jobs', async () => {
        // Arrange
        const { syncWorker } = setup(async () => {
            throw new DocumentNotFoundError('https://pod.example/missing');
        });

        // Act
        const run = syncWorker.run(createContext(new AbortController().signal));

        // Assert
        await expect(run).rejects.toBeInstanceOf(DocumentNotFoundError);
    });

    function setup(runJob: (jobId: number, main: ReturnType<typeof connectMain>) => Promise<SyncJobRunnerResult>) {
        const worker = new FakeWorker();
        const methods = {
            boot: vi.fn(),
            runJob: vi.fn((jobId: number) => runJob(jobId, main)),
            cancelJob: vi.fn((_: number): unknown => undefined),
        };
        const main = connectMain(worker, methods);

        return { worker, methods, syncWorker: new TestSyncWorker(worker) };
    }

    function connectMain(worker: FakeWorker, methods: RpcMethods) {
        return createRpcEndpoint<SyncWorkerMainMethods>(worker.scope as unknown as RpcPort, methods, {
            errorSerializer: soukaiErrorSerializer,
        });
    }

    function createContext(signal: AbortSignal): SyncJobRunnerContext {
        return {
            signal,
            config: { applicationModels: [], userProfile: {} } as unknown as SyncJobRunnerContext['config'],
            emit: vi.fn(async () => undefined),
            updateProgress: vi.fn(async () => undefined),
            refreshLocalChanges: vi.fn(async () => undefined),
        };
    }
});
