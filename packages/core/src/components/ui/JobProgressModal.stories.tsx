import { createStoryJob, storyJobArgTypes, storyJobArgs } from '@aerogel/core/testing/storybook';
import type { StoryJobArgs } from '@aerogel/core/testing/storybook';
import { ModalStory, modalStoryParameters } from '@aerogel/storybook';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { computed } from 'vue';

import JobProgressModal from './JobProgressModal.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = StoryJobArgs & { message?: string };

const meta: Meta<StoryArgs> = {
    title: 'Core/JobProgressModal',
    component: JobProgressModal,
    tags: ['!autodocs'],
    parameters: modalStoryParameters,
    argTypes: {
        ...storyJobArgTypes,
        message: { control: 'text' },
    },
    args: {
        ...storyJobArgs,
        message: 'Importing recipes...',
    },
    render: (args) => ({
        setup() {
            const job = computed(() => createStoryJob(args));

            return () => <ModalStory component={JobProgressModal} props={{ job: job.value, message: args.message }} />;
        },
    }),
};

export const Default: Story = {};

export const DefaultMessage: Story = {
    args: { message: undefined },
};

export const WithoutCount: Story = {
    args: { completed: 0, total: 0 },
};

export const RateLimited: Story = {
    args: { rateLimitDelay: 25 },
};

export default meta;
