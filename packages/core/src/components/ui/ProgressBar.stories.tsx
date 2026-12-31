import type { Meta, StoryObj } from '@storybook/vue3-vite';

import ProgressBar from './ProgressBar.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    progress: number;
    filledClass?: string;
    overflowClass?: string;
};

const meta: Meta<StoryArgs> = {
    title: 'Core/ProgressBar',
    component: ProgressBar,
    argTypes: {
        progress: {
            control: { type: 'range', min: 0, max: 2, step: 0.05 },
            description: 'Decimal between 0 and 1, greater values are displayed as overflow.',
        },
        filledClass: { control: 'text' },
        overflowClass: { control: 'text' },
    },
    args: { progress: 0.6 },
    render: (args) => () => <ProgressBar {...args} class="max-w-sm" />,
};

export const Default: Story = {};

export const Empty: Story = {
    args: { progress: 0 },
};

export const Completed: Story = {
    args: { progress: 1 },
};

export const Overflow: Story = {
    args: { progress: 1.25 },
};

export const CustomColor: Story = {
    args: { filledClass: 'bg-success-500' },
};

export default meta;
