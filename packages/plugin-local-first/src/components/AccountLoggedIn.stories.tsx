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
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { SyncStatuses } from 'soukai-bis';

import AccountLoggedIn from './AccountLoggedIn.vue';

type StoryArgs = AccountStoryArgs & CustomSyncsStoryArgs;
type Story = StoryObj<typeof meta>;

const meta: Meta<StoryArgs> = {
    title: 'Local First/AccountLoggedIn',
    component: AccountLoggedIn,
    tags: ['!autodocs'],
    argTypes: { ...accountStoryArgTypes, ...customSyncsStoryArgTypes },
    args: {
        ...accountStoryArgs,
        ...customSyncsStoryArgs,
        session: 'logged-in',
        syncStatus: SyncStatuses.Online,
        syncReady: true,
    },
    render: (args) => ({
        setup() {
            useAccountState(args);
            useCustomSyncsState(args);

            return () => <AccountLoggedIn key={`${args.customSyncs}-${args.customSyncStatus}`} />;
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

export const WithCustomSync: Story = {
    args: { customSyncs: 1, customSyncStatus: 'running' },
};

export const WithMultipleCustomSyncs: Story = {
    args: { customSyncs: 2, customSyncStatus: 'running' },
};

export const WithCustomSyncPaused: Story = {
    args: { customSyncs: 1, customSyncStatus: 'paused' },
};

export default meta;
