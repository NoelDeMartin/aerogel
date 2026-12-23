import SyncWorker from '@aerogel/plugin-local-first/workers/SyncWorker';

import type FakeWorker from './FakeWorker';

export default class TestSyncWorker extends SyncWorker {
    constructor(private fakeWorker: FakeWorker) {
        super('test');
    }

    protected override async createWebWorker(): Promise<Worker> {
        return this.fakeWorker as unknown as Worker;
    }
}
