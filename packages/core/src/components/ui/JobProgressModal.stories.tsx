import { ModalStory, createFakeJob, fakeJobArgTypes, fakeJobArgs, modalStoryParameters } from '@aerogel/storybook';
import type { FakeJobArgs } from '@aerogel/storybook';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { computed } from 'vue';

import JobProgressModal from './JobProgressModal.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = FakeJobArgs & { message?: string };

const meta: Meta<StoryArgs> = {
    title: 'Core/JobProgressModal',
    component: JobProgressModal,
    tags: ['!autodocs'],
    parameters: modalStoryParameters,
    argTypes: {
        ...fakeJobArgTypes,
        message: { control: 'text' },
    },
    args: {
        ...fakeJobArgs,
        message: 'Importing recipes...',
    },
    render: (args) => ({
        setup() {
            const job = computed(() => createFakeJob(args));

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
