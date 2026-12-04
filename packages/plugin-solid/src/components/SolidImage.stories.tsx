import type { Meta, StoryObj } from '@storybook/vue3-vite';

import SolidImage from './SolidImage.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    variant: 'default' | 'missing' | 'error' | 'customFallback';
};

const sampleImageUrl =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#3b82f6"/><circle cx="42" cy="42" r="14" fill="#fde047"/><path d="M12 104 46 62l22 24 16-18 24 36Z" fill="#bfdbfe"/></svg>',
    );

const brokenImageUrl = 'data:image/png;base64,invalid';

const sources: Record<StoryArgs['variant'], string | undefined> = {
    default: sampleImageUrl,
    missing: undefined,
    error: brokenImageUrl,
    customFallback: brokenImageUrl,
};

const meta: Meta<StoryArgs> = {
    title: 'Solid/SolidImage',
    component: SolidImage,
    args: {
        variant: 'default',
    },
    argTypes: {
        variant: {
            control: 'select',
            options: ['default', 'missing', 'error', 'customFallback'],
        },
    },
    render: (args) =>
        args.variant === 'customFallback' ? (
            <SolidImage src={sources[args.variant]} alt="Sample image" class="size-24 rounded-lg object-cover">
                {{
                    fallback: ({ failed }: { failed: boolean }) => (
                        <div class="flex size-24 items-center justify-center rounded-lg border border-dashed border-gray-400 text-xs text-gray-500 dark:border-gray-600 dark:text-gray-400">
                            {failed ? 'Failed to load' : 'No image'}
                        </div>
                    ),
                }}
            </SolidImage>
        ) : (
            <SolidImage src={sources[args.variant]} alt="Sample image" class="size-24 rounded-lg object-cover" />
        ),
};

export const Default: Story = {};

export const Missing: Story = {
    args: { variant: 'missing' },
};

export const Error: Story = {
    args: { variant: 'error' },
};

export const CustomFallback: Story = {
    args: { variant: 'customFallback' },
};

export default meta;
