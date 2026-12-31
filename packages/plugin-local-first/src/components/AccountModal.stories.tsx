import LocalFirstFake from '@aerogel/plugin-local-first/services/LocalFirst.fake';
import {
    accountStoryArgTypes,
    accountStoryArgs,
    customSyncsStoryArgTypes,
    customSyncsStoryArgs,
    useAccountState,
    useCustomSyncsState,
    type AccountStoryArgs,
    type CustomSyncsStoryArgs,
} from '@aerogel/plugin-local-first/testing/storybook';
import StorySyncJob from '@aerogel/plugin-local-first/testing/stubs/StorySyncJob';
import { SolidFake } from '@aerogel/plugin-solid';
import { ModalStory, modalStoryParameters } from '@aerogel/storybook';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { SyncStatuses } from 'soukai-bis';
import { screen, userEvent } from 'storybook/test';
import { onUnmounted, watch } from 'vue';

import AccountModal from './AccountModal.vue';

type StoryArgs = AccountStoryArgs & CustomSyncsStoryArgs & { rateLimitDelay: number };
type Story = StoryObj<typeof meta>;

const meta: Meta<StoryArgs> = {
    title: 'Local First/AccountModal',
    component: AccountModal,
    tags: ['!autodocs'],
    parameters: modalStoryParameters,
    argTypes: {
        ...accountStoryArgTypes,
        ...customSyncsStoryArgTypes,
        rateLimitDelay: {
            control: { type: 'number', min: 0 },
            description: 'Seconds until throttled requests are retried (it is only shown while syncing).',
        },
    },
    args: {
        ...accountStoryArgs,
        ...customSyncsStoryArgs,
        session: 'logged-in',
        syncStatus: SyncStatuses.Online,
        syncReady: true,
        rateLimitDelay: 0,
    },
    render: (args) => ({
        setup() {
            useAccountState(args);
            useCustomSyncsState(args);
            watch(
                [() => args.syncStatus, () => args.rateLimitDelay],
                ([syncStatus, rateLimitDelay]) => {
                    LocalFirstFake.syncJob =
                        syncStatus === SyncStatuses.Syncing
                            ? new StorySyncJob(
                                  { userProfile: SolidFake.fakeProfile(args.userName), applicationModels: [] },
                                  rateLimitDelay,
                              )
                            : null;
                },
                { immediate: true },
            );
            onUnmounted(() => (LocalFirstFake.syncJob = null));

            return () => <ModalStory key={`${args.customSyncs}-${args.customSyncStatus}`} component={AccountModal} />;
        },
    }),
};

export const UpToDate: Story = {};

export const LocalChanges: Story = {
    args: { localChangesCount: 3 },
};

export const Syncing: Story = {
    args: { syncStatus: SyncStatuses.Syncing },
};

export const SyncingWithRateLimit: Story = {
    args: { ...Syncing.args, rateLimitDelay: 25 },
};

export const Paused: Story = {
    args: { syncPaused: true },
};

export const Offline: Story = {
    args: { syncStatus: SyncStatuses.Offline },
};

export const NotBackedUp: Story = {
    args: { syncReady: false },
};

export const SyncError: Story = {
    args: { syncError: 'Could not synchronize changes (fake error).' },
};

export const Reconnecting: Story = {
    args: { session: 'disconnected', syncStatus: SyncStatuses.Disconnected, loginOngoing: true },
};

export const Disconnected: Story = {
    args: { session: 'disconnected', syncStatus: SyncStatuses.Disconnected },
};

export const SessionExpired: Story = {
    args: { session: 'expired', syncStatus: SyncStatuses.Disconnected },
};

export const ConnectionError: Story = {
    args: { session: 'error', syncStatus: SyncStatuses.Disconnected },
};

export const WithCustomSync: Story = {
    args: { customSyncs: 1, customSyncStatus: 'running' },
};

export const WithCustomSyncWhileSyncing: Story = {
    args: { ...Syncing.args, customSyncs: 1, customSyncStatus: 'running' },
};

export const WithCustomSyncWhileRateLimited: Story = {
    args: { ...SyncingWithRateLimit.args, customSyncs: 1, customSyncStatus: 'running' },
};

export const WithMultipleCustomSyncs: Story = {
    args: { customSyncs: 2, customSyncStatus: 'running' },
};

export const WithCustomSyncPaused: Story = {
    args: { ...Paused.args, customSyncs: 1, customSyncStatus: 'paused' },
};

export const WithCustomSyncWhileDisconnected: Story = {
    args: { ...SessionExpired.args, customSyncs: 1, customSyncStatus: 'running' },
};

export const WithCustomSyncAdvancedOption: Story = {
    args: { customSyncs: 1, customSyncStatus: 'idle' },
    async play() {
        await userEvent.click(await screen.findByText('Advanced options'));
    },
};

export default meta;
