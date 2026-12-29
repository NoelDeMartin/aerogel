import { range, required } from '@noeldemartin/utils';
import { Job } from 'soukai-bis';
import type { JobStalled } from 'soukai-bis';

export default class FakeJob extends Job<void> {
    constructor(totalItems: number) {
        super();

        this.status = { completed: false, children: range(totalItems).map(() => ({ completed: false })) };
    }

    public async completeItem(index: number): Promise<void> {
        await this.updateProgress((status) => (required(status.children?.[index]).completed = true));
    }

    public async setStalled(stalled: JobStalled | null): Promise<void> {
        await this.updateProgress((status) => (status.stalled = stalled));
    }

    protected override async run(): Promise<void> {}
}
