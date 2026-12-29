import LocalFirstFake from '@aerogel/plugin-local-first/services/LocalFirst.fake';
import { SyncJob, SyncStatuses } from 'soukai-bis';
import type { JobCount, JobStalled, SyncJobConfig } from 'soukai-bis';

export default class StorySyncJob extends SyncJob {
    private storyStalled: JobStalled | null;

    constructor(config: SyncJobConfig, rateLimitDelay: number = 0) {
        super(config);

        this.storyStalled =
            rateLimitDelay > 0
                ? { reason: 'rate-limited', retryAt: new Date(Date.now() + rateLimitDelay * 1000) }
                : null;
    }

    public override get progress(): number {
        return 0.6;
    }

    public override get count(): JobCount {
        return { completed: 1234, total: 2056 };
    }

    public override get stalled(): JobStalled | null {
        return this.storyStalled;
    }

    public override get cancelled(): boolean {
        return this.cancellationRequested;
    }

    public override async cancel(): Promise<void> {
        void super.cancel();

        LocalFirstFake.setState({ status: SyncStatuses.Online, syncJob: null });
    }
}
