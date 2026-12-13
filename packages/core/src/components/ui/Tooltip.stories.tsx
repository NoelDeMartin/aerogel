import type { Meta, StoryObj } from '@storybook/vue3-vite';

import Button from './Button.vue';
import Tooltip from './Tooltip.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    text: string;
    side?: 'top' | 'right' | 'bottom' | 'left';
    align?: 'start' | 'center' | 'end';
};

const meta: Meta<StoryArgs> = {
    title: 'Core/Tooltip',
    component: Tooltip,
    argTypes: {
        text: { control: 'text' },
        side: { control: 'select', options: ['top', 'right', 'bottom', 'left'] },
        align: { control: 'select', options: ['start', 'center', 'end'] },
    },
    args: {
        text: 'Helpful details about this action.',
        side: 'top',
    },
    render: (args) => ({
        setup() {
            return () => (
                <div class="flex items-center justify-center p-16">
                    <Tooltip text={args.text} side={args.side} align={args.align}>
                        <Button>Hover or focus me</Button>
                    </Tooltip>
                </div>
            );
        },
    }),
};

export const Default: Story = {};

export const Bottom: Story = {
    args: { side: 'bottom' },
};

export const RichContent: Story = {
    render: () => ({
        setup() {
            return () => (
                <div class="flex items-center justify-center p-16">
                    <Tooltip>
                        {{
                            default: () => <Button>Rich tooltip</Button>,
                            content: () => (
                                <p>
                                    Supports <strong>custom slot</strong> content.
                                </p>
                            ),
                        }}
                    </Tooltip>
                </div>
            );
        },
    }),
};

export default meta;
