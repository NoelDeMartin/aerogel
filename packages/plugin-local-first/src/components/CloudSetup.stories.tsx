import Cloud from '@aerogel/plugin-local-first/services/Cloud';
import { CloudStatus } from '@aerogel/plugin-local-first/services/Cloud.state';
import {
    accountStoryArgTypes,
    accountStoryArgs,
    useAccountState,
    type AccountStoryArgs,
} from '@aerogel/plugin-local-first/testing/storybook';
import type { Meta, StoryObj } from '@storybook/vue3-vite';

import CloudSetup from './CloudSetup.vue';

type StoryArgs = AccountStoryArgs & { customIcon: boolean };
type Story = StoryObj<typeof meta>;

const meta: Meta<StoryArgs> = {
    title: 'Local First/CloudSetup',
    component: CloudSetup,
    tags: ['!autodocs'],
    parameters: { layout: 'fullscreen' },
    argTypes: {
        ...accountStoryArgTypes,
        customIcon: {
            control: 'boolean',
            description: 'Replace the default icon using the `icon` slot, reading `$cloud.setupStatus`.',
        },
    },
    args: {
        ...accountStoryArgs,
        session: 'logged-in',
        cloudStatus: CloudStatus.Online,
        cloudReady: false,
        customIcon: false,
    },
    render: (args) => ({
        setup() {
            useAccountState(args);

            return () => (
                <div class="flex min-h-screen flex-col">
                    <CloudSetup>
                        {{
                            default: () => (
                                <p class="p-8 text-center">The application is shown once the setup is done.</p>
                            ),
                            ...(args.customIcon && {
                                icon: () => (
                                    <span class="text-6xl" role="img" aria-label="Logo">
                                        {Cloud.setupStatus === 'failed' ? '💥' : '🐙'}
                                    </span>
                                ),
                            }),
                        }}
                    </CloudSetup>
                </div>
            );
        },
    }),
};

// While the setup is ongoing, the cloud is already ready (it is waiting for the first sync to finish).
const ongoing = { setupOngoing: true, cloudReady: true };

export const SetupPending: Story = {};

export const SetupDismissed: Story = {
    args: { setupDismissed: true },
};

export const Syncing: Story = {
    args: { ...ongoing, cloudStatus: CloudStatus.Syncing },
};

export const Stopping: Story = {
    args: { ...ongoing, setupStopped: true, cloudStatus: CloudStatus.Syncing },
};

export const Stopped: Story = {
    args: { ...ongoing, setupStopped: true },
};

export const Offline: Story = {
    args: { ...ongoing, cloudStatus: CloudStatus.Offline },
};

export const Failed: Story = {
    args: { ...ongoing, setupError: 'Could not synchronize data (fake error).' },
};

export const Disconnected: Story = {
    args: { ...ongoing, session: 'disconnected', cloudStatus: CloudStatus.Disconnected },
};

export const Reconnecting: Story = {
    args: {
        ...ongoing,
        session: 'disconnected',
        cloudStatus: CloudStatus.Disconnected,
        loginOngoing: true,
    },
};

export const SetupCompleted: Story = {
    args: { cloudReady: true },
};

export const CustomIcon: Story = {
    args: { customIcon: true },
};

export default meta;
