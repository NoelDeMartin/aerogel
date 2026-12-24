import {
    accountStoryArgTypes,
    accountStoryArgs,
    useAccountState,
    type AccountStoryArgs,
} from '@aerogel/plugin-local-first/testing/storybook';
import { ModalStory, modalStoryParameters } from '@aerogel/storybook';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { SyncStatuses } from 'soukai-bis';

import AccountModal from './AccountModal.vue';

type Story = StoryObj<typeof meta>;

const meta: Meta<AccountStoryArgs> = {
    title: 'Local First/AccountModal',
    component: AccountModal,
    tags: ['!autodocs'],
    parameters: modalStoryParameters,
    argTypes: accountStoryArgTypes,
    args: {
        ...accountStoryArgs,
        session: 'logged-in',
        syncStatus: SyncStatuses.Online,
        syncReady: true,
    },
    render: (args) => ({
        setup() {
            useAccountState(args);

            return () => <ModalStory component={AccountModal} />;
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

export default meta;
