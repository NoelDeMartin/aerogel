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
        customIcon: { control: 'boolean', description: 'Replace the default icon using the `icon` slot.' },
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
                                icon: ({ ongoing }: { ongoing: boolean }) => (
                                    <span class="text-6xl" role="img" aria-label="Logo">
                                        {ongoing ? '🚀' : '🐙'}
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

export const SetupPending: Story = {};

export const SetupDismissed: Story = {
    args: { setupDismissed: true },
};

export const BackingUp: Story = {
    args: { setupOngoing: true, cloudStatus: CloudStatus.Syncing },
};

export const BackingUpOffline: Story = {
    args: { setupOngoing: true, cloudStatus: CloudStatus.Offline },
};

export const BackingUpFailed: Story = {
    args: { setupOngoing: true, setupError: 'Could not back up data (fake error).' },
};

export const BackingUpDisconnected: Story = {
    args: { setupOngoing: true, session: 'disconnected', cloudStatus: CloudStatus.Disconnected },
};

export const BackingUpReconnecting: Story = {
    args: {
        setupOngoing: true,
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
