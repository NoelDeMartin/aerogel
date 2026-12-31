import { createStoryJob, storyJobArgTypes, storyJobArgs } from '@aerogel/core/testing/storybook';
import type { StoryJobArgs } from '@aerogel/core/testing/storybook';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { computed } from 'vue';

import ProgressStatus from './ProgressStatus.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = StoryJobArgs & {
    label?: string;
    details?: string;
    paused: boolean;
    colorClass?: string;
};

const meta: Meta<StoryArgs> = {
    title: 'Core/ProgressStatus',
    component: ProgressStatus,
    argTypes: {
        ...storyJobArgTypes,
        label: { control: 'text', description: 'Shows the percentage by default.' },
        details: { control: 'text', description: 'Shows the items count of the job by default.' },
        paused: { control: 'boolean' },
        colorClass: { control: 'text' },
    },
    args: { ...storyJobArgs, paused: false },
    render: (args) => ({
        setup() {
            const job = computed(() => createStoryJob(args));

            return () => (
                <ProgressStatus
                    class="max-w-md"
                    job={job.value}
                    label={args.label}
                    details={args.details}
                    paused={args.paused}
                    colorClass={args.colorClass}
                />
            );
        },
    }),
};

export const Default: Story = {};

export const WithLabel: Story = {
    args: { label: 'Synchronizing...' },
};

export const WithoutCount: Story = {
    args: { completed: 0, total: 0 },
};

export const RateLimited: Story = {
    args: { rateLimitDelay: 25 },
};

export const Paused: Story = {
    args: { label: 'Synchronization paused', paused: true },
};

export const CustomColor: Story = {
    args: { colorClass: 'text-green-500' },
};

export default meta;
