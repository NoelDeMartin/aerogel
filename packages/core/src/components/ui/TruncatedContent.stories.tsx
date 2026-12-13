import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ref } from 'vue';

import TruncatedContent from './TruncatedContent.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    paragraphs: number;
    maxLines?: number;
    fade: boolean;
    togglePosition: 'start' | 'center' | 'end';
    showMoreLabel?: string;
    showLessLabel?: string;
};

const PARAGRAPHS = [
    'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer nec odio. Praesent libero. Sed cursus ante dapibus diam. Sed nisi. Nulla quis sem at nibh elementum imperdiet.',
    'Duis sagittis ipsum. Praesent mauris. Fusce nec tellus sed augue semper porta. Mauris massa. Vestibulum lacinia arcu eget nulla. Class aptent taciti sociosqu ad litora torquent per conubia nostra.',
    'Curabitur sodales ligula in libero. Sed dignissim lacinia nunc. Curabitur tortor. Pellentesque nibh. Aenean quam. In scelerisque sem at dolor. Maecenas mattis. Sed convallis tristique sem.',
    'Proin ut ligula vel nunc egestas porttitor. Morbi lectus risus, iaculis vel, suscipit quis, luctus non, massa. Fusce ac turpis quis ligula lacinia aliquet. Mauris ipsum.',
    'Nulla metus metus, ullamcorper vel, tincidunt sed, euismod in, nibh. Quisque volutpat condimentum velit. Class aptent taciti sociosqu ad litora torquent per conubia nostra, per inceptos himenaeos.',
];

function renderParagraphs(count: number) {
    return Array.from({ length: count }, (_, index) => (
        <p class="mb-3 last:mb-0">{PARAGRAPHS[index % PARAGRAPHS.length]}</p>
    ));
}

const meta: Meta<StoryArgs> = {
    title: 'Core/TruncatedContent',
    component: TruncatedContent,
    argTypes: {
        paragraphs: { control: { type: 'range', min: 1, max: 10, step: 1 } },
        maxLines: { control: { type: 'range', min: 1, max: 15, step: 1 } },
        fade: { control: 'boolean' },
        togglePosition: { control: 'select', options: ['start', 'center', 'end'] },
        showMoreLabel: { control: 'text' },
        showLessLabel: { control: 'text' },
    },
    args: {
        paragraphs: 4,
        fade: true,
        togglePosition: 'center',
    },
    render: (args) => ({
        setup() {
            return () => (
                <TruncatedContent
                    class="max-w-md"
                    maxLines={args.maxLines}
                    fade={args.fade}
                    togglePosition={args.togglePosition}
                    showMoreLabel={args.showMoreLabel || undefined}
                    showLessLabel={args.showLessLabel || undefined}
                >
                    {renderParagraphs(args.paragraphs)}
                </TruncatedContent>
            );
        },
    }),
};

export const Default: Story = {};

export const ToggleStart: Story = {
    args: { togglePosition: 'start' },
};

export const ToggleEnd: Story = {
    args: { togglePosition: 'end' },
};

export const ShortContent: Story = {
    args: { paragraphs: 1, maxLines: 8 },
};

export const CustomLines: Story = {
    args: { maxLines: 8 },
};

export const WithoutFade: Story = {
    args: { fade: false },
};

export const CustomLabels: Story = {
    args: { showMoreLabel: 'Read more', showLessLabel: 'Read less' },
};

export const CustomToggle: Story = {
    render: () => ({
        setup() {
            const expanded = ref(false);

            return () => (
                <TruncatedContent
                    class="max-w-md"
                    expanded={expanded.value}
                    onUpdate:expanded={(value: boolean) => (expanded.value = value)}
                >
                    {{
                        default: () => renderParagraphs(4),
                        toggle: ({ expanded: isExpanded, toggle }: { expanded: boolean; toggle: () => void }) => (
                            <button
                                type="button"
                                class="mt-2 rounded-md border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50"
                                onClick={() => toggle()}
                            >
                                {isExpanded ? 'Collapse' : 'Expand'}
                            </button>
                        ),
                    }}
                </TruncatedContent>
            );
        },
    }),
};

export default meta;
