import type { Meta, StoryObj } from '@storybook/vue3-vite';

import Button from './Button.vue';
import Tooltip from './Tooltip.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    text: string;
    markdown?: boolean;
    side?: 'top' | 'right' | 'bottom' | 'left';
    align?: 'start' | 'center' | 'end';
};

const meta: Meta<StoryArgs> = {
    title: 'Core/Tooltip',
    component: Tooltip,
    argTypes: {
        text: { control: 'text' },
        markdown: { control: 'boolean' },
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
                    <Tooltip text={args.text} markdown={args.markdown} side={args.side} align={args.align}>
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

export const Markdown: Story = {
    args: {
        markdown: true,
        text: 'Supports **bold**, *italics*, and [links](https://example.com).\n\n- First item\n- Second item\n\n> And quotes.',
    },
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
