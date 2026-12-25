import LocalFirstFake from '@aerogel/plugin-local-first/services/LocalFirst.fake';
import { SyncJob, SyncStatuses } from 'soukai-bis';

export default class StorySyncJob extends SyncJob {
    public override get progress(): number {
        return 0.6;
    }

    public override get cancelled(): boolean {
        return this.cancellationRequested;
    }

    public override async cancel(): Promise<void> {
        void super.cancel();

        LocalFirstFake.setState({ status: SyncStatuses.Online, syncJob: null });
    }
}
