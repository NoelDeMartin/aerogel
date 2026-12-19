import LocalFirst from '@aerogel/plugin-local-first/services/LocalFirst';
import LocalFirstFake from '@aerogel/plugin-local-first/services/LocalFirst.fake';
import {
    accountStoryArgTypes,
    accountStoryArgs,
    useAccountState,
    type AccountStoryArgs,
} from '@aerogel/plugin-local-first/testing/storybook';
import { SolidFake } from '@aerogel/plugin-solid';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { SyncJob, SyncSetupStatuses, SyncStatuses } from 'soukai-bis';
import { onUnmounted, watch } from 'vue';

import SyncSetup from './SyncSetup.vue';

type StoryArgs = AccountStoryArgs & { customIcon: boolean; showProgress: boolean };
type Story = StoryObj<typeof meta>;

class StorySyncJob extends SyncJob {
    public override get progress(): number {
        return 0.6;
    }
}

const meta: Meta<StoryArgs> = {
    title: 'Local First/SyncSetup',
    component: SyncSetup,
    tags: ['!autodocs'],
    parameters: { layout: 'fullscreen' },
    argTypes: {
        ...accountStoryArgTypes,
        customIcon: {
            control: 'boolean',
            description: 'Replace the default icon using the `icon` slot, reading `$localFirst.setupStatus`.',
        },
        showProgress: { control: 'boolean', description: 'Show the progress of a sync job during setup.' },
    },
    args: {
        ...accountStoryArgs,
        session: 'logged-in',
        syncStatus: SyncStatuses.Online,
        syncReady: false,
        customIcon: false,
        showProgress: false,
    },
    render: (args) => ({
        setup() {
            useAccountState(args);
            watch(
                () => args.showProgress,
                (showProgress) => {
                    LocalFirstFake.syncJob = showProgress
                        ? new StorySyncJob({ userProfile: SolidFake.fakeProfile(args.userName), applicationModels: [] })
                        : null;
                },
                { immediate: true },
            );
            onUnmounted(() => (LocalFirstFake.syncJob = null));

            return () => (
                <div class="flex min-h-screen flex-col">
                    <SyncSetup>
                        {{
                            default: () => (
                                <p class="p-8 text-center">The application is shown once the setup is done.</p>
                            ),
                            ...(args.customIcon && {
                                icon: () => (
                                    <span class="text-6xl" role="img" aria-label="Logo">
                                        {LocalFirst.setupStatus === 'failed' ? '💥' : '🐙'}
                                    </span>
                                ),
                            }),
                        }}
                    </SyncSetup>
                </div>
            );
        },
    }),
};

// While the setup is ongoing, sync is already ready (it is waiting for the first sync to finish).
const ongoing = { setupOngoing: true, syncReady: true };

export const SetupPending: Story = {};

export const LongAccountName: Story = {
    args: { userName: 'Alexandria Montgomery Fitzgerald with a very long Solid account name' },
};

export const UnnamedAccount: Story = {
    args: { userName: '' },
};

export const SetupDismissed: Story = {
    args: { setupDismissed: true },
};

export const Syncing: Story = {
    args: { ...ongoing, syncStatus: SyncStatuses.Syncing, setupStatus: SyncSetupStatuses.Syncing },
};

export const SyncingWithProgress: Story = {
    args: { ...Syncing.args, showProgress: true },
};

export const Pausing: Story = {
    args: { ...ongoing, setupPaused: true, syncStatus: SyncStatuses.Syncing, setupStatus: SyncSetupStatuses.Syncing },
};

export const Paused: Story = {
    args: { ...ongoing, setupPaused: true, setupStatus: SyncSetupStatuses.Paused },
};

export const Offline: Story = {
    args: { ...ongoing, syncStatus: SyncStatuses.Offline, setupStatus: SyncSetupStatuses.Offline },
};

export const Failed: Story = {
    args: {
        ...ongoing,
        setupStatus: SyncSetupStatuses.Failed,
        setupError: 'Could not synchronize data (fake error).',
    },
};

export const Disconnected: Story = {
    args: {
        ...ongoing,
        session: 'disconnected',
        syncStatus: SyncStatuses.Disconnected,
        setupStatus: SyncSetupStatuses.Disconnected,
    },
};

export const Reconnecting: Story = {
    args: {
        ...ongoing,
        session: 'disconnected',
        syncStatus: SyncStatuses.Disconnected,
        setupStatus: SyncSetupStatuses.Disconnected,
        loginOngoing: true,
    },
};

export const SetupCompleted: Story = {
    args: { syncReady: true, setupStatus: SyncSetupStatuses.Completed },
};

export const CustomIcon: Story = {
    args: { customIcon: true },
};

export default meta;
