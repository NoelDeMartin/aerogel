import { StartupCrash } from '@aerogel/core';
import SolidFake from '@aerogel/plugin-solid/services/Solid.fake';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { onUnmounted, watchEffect } from 'vue';

type StoryArgs = { session: 'signed-out' | 'signed-in' | 'disconnected'; userName: string };
type Story = StoryObj<typeof meta>;

const meta: Meta<StoryArgs> = {
    title: 'Solid/StartupCrash',
    component: StartupCrash,
    parameters: { layout: 'fullscreen' },
    argTypes: {
        session: { control: 'select', options: ['signed-out', 'signed-in', 'disconnected'] },
    },
    args: { session: 'signed-out', userName: 'Alice Cooper' },
    render: (args) => ({
        setup() {
            const initialState = SolidFake.sessionState;

            watchEffect(() => {
                const profile = SolidFake.fakeProfile(args.userName);

                if (args.session === 'signed-in') {
                    SolidFake.fakeState({
                        status: 'connected',
                        user: profile,
                        session: SolidFake.fakeSession(profile),
                    });
                } else if (args.session === 'disconnected') {
                    SolidFake.fakeState({
                        status: 'disconnected',
                        reason: 'login-required',
                        user: profile,
                        error: null,
                    });
                } else {
                    SolidFake.fakeState({ status: 'loggedOut', error: null });
                }
            });
            onUnmounted(() => {
                SolidFake.fakeState(initialState);
            });

            return () => (
                <div class="flex min-h-screen flex-col">
                    <StartupCrash />
                </div>
            );
        },
    }),
};

export const SignedOut: Story = {};

export const SignedIn: Story = {
    args: { session: 'signed-in' },
};

export const Disconnected: Story = {
    args: { session: 'disconnected' },
};

export const LongAccountName: Story = {
    args: { session: 'signed-in', userName: 'Alexandria Montgomery Fitzgerald with a very long Solid account name' },
};

export default meta;
