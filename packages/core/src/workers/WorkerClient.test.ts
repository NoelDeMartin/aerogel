import { PromisedValue } from '@noeldemartin/utils';
import { describe, expect, it, vi } from 'vite-plus/test';

import FakeWorker from './testing/stubs/FakeWorker';
import TestWorkerClient from './testing/stubs/TestWorkerClient';

describe('WorkerClient', () => {
    it('terminates workers that were still being created', async () => {
        // Arrange
        const worker = new FakeWorker();
        const creation = new PromisedValue<Worker>();
        const client = new TestWorkerClient(() => creation);

        // Act
        const start = client.start();

        client.terminate();
        creation.resolve(worker as unknown as Worker);

        // Assert
        await expect(start).rejects.toThrow('was terminated');
        expect(worker.terminate).toHaveBeenCalledOnce();
    });

    it('tries again after failing to create a worker', async () => {
        // Arrange
        const createWebWorker = vi
            .fn<() => Promise<Worker>>()
            .mockRejectedValueOnce(new Error('Failed loading script'))
            .mockResolvedValueOnce(new FakeWorker() as unknown as Worker);
        const client = new TestWorkerClient(createWebWorker);

        // Act & Assert
        await expect(client.start()).rejects.toThrow('Failed loading script');
        await expect(client.start()).resolves.toBeUndefined();
    });
});
