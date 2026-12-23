import WorkerClient from '@aerogel/core/workers/WorkerClient';
import type { WorkerMethods } from '@aerogel/core/workers/WorkerClient';

export default class TestWorkerClient extends WorkerClient<WorkerMethods> {
    constructor(protected createWebWorker: () => Promise<Worker>) {
        super('test');
    }

    public async start(): Promise<void> {
        await this.getEndpoint();
    }
}
