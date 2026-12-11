import App from '@aerogel/core/services/App';
import { ModalStory, modalStoryParameters } from '@aerogel/storybook';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { onUnmounted, watch } from 'vue';

import SettingsModal from './SettingsModal.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    devMode: boolean;
};

const meta: Meta<StoryArgs> = {
    title: 'Core/SettingsModal',
    component: SettingsModal,
    tags: ['!autodocs'],
    parameters: modalStoryParameters,
    args: { devMode: false },
    render: (args) => ({
        setup() {
            watch(
                () => args.devMode,
                (devMode) => App.setState({ devMode }),
                { immediate: true },
            );

            onUnmounted(() => App.setState({ devMode: false }));

            return () => <ModalStory component={SettingsModal} />;
        },
    }),
};

export const Default: Story = {};

export const DeveloperMode: Story = {
    args: { devMode: true },
};

export default meta;
