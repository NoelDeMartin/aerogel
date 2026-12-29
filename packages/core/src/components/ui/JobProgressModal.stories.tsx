import { ModalStory, modalStoryParameters } from '@aerogel/storybook';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import type { Job } from 'soukai-bis';
import { computed } from 'vue';

import JobProgressModal from './JobProgressModal.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    message?: string;
    progress: number;
    completed: number;
    total: number;
    rateLimitDelay: number;
};

function createStoryJob({ progress, completed, total, rateLimitDelay }: StoryArgs): Job {
    return {
        progress,
        count: total > 0 ? { completed, total } : null,
        stalled:
            rateLimitDelay > 0
                ? { reason: 'rate-limited', retryAt: new Date(Date.now() + rateLimitDelay * 1000) }
                : null,
        listeners: { add: () => () => {} },
        cancel: async () => {},
    } as unknown as Job;
}

const meta: Meta<StoryArgs> = {
    title: 'Core/JobProgressModal',
    component: JobProgressModal,
    tags: ['!autodocs'],
    parameters: modalStoryParameters,
    argTypes: {
        message: { control: 'text' },
        progress: { control: { type: 'range', min: 0, max: 1, step: 0.05 } },
        completed: { control: { type: 'number', min: 0 } },
        total: { control: { type: 'number', min: 0 }, description: 'Use 0 for jobs without an items count.' },
        rateLimitDelay: {
            control: { type: 'number', min: 0 },
            description: 'Seconds until throttled requests are retried.',
        },
    },
    args: {
        message: 'Importing recipes...',
        progress: 0.6,
        completed: 1234,
        total: 2056,
        rateLimitDelay: 0,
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
