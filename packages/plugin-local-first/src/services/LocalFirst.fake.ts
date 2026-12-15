import { trackSyncedModels } from '@aerogel/reactivity';
import { facade } from '@noeldemartin/utils';

import { LocalFirstService } from './LocalFirst';
import type { SetupContainerUrls } from './LocalFirst';

export class FakeLocalFirstService extends LocalFirstService {
    public fakeSetupContainerUrls: SetupContainerUrls = {
        Task: 'https://alice.example/tasks/',
        Note: 'https://alice.example/notes/',
    };

    public override async getDefaultSetupContainerUrls(): Promise<SetupContainerUrls> {
        return { ...this.fakeSetupContainerUrls };
    }

    public override async setup(): Promise<void> {
        // Setting up sync is not supported.
    }

    public override async sync(): Promise<void> {
        // Synchronizing is not supported.
    }

    protected override async boot(): Promise<void> {
        trackSyncedModels();
    }
}

export default facade(FakeLocalFirstService);
