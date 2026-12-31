import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ref } from 'vue';

import Markdown from './Markdown.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    text: string;
    inline: boolean;
    truncate: boolean;
    truncatedMaxLines?: number;
    truncatedShowMoreLabel?: string;
    truncatedShowLessLabel?: string;
    truncatedTogglePosition?: 'start' | 'center' | 'end';
};

const SHOWCASE = `
## Getting started

Markdown supports **bold**, *italic*, ~~strikethrough~~, and \`inline code\`. You can also [link to other pages](https://example.com) within a paragraph.

### Links

- [External link](https://example.com)
- [**Bold link**](https://example.com/bold)
- [Link to a section](#lists)
- https://example.com/plain-url

### Lists

- Movies
- Shows
    - Seasons
    - Episodes

1. Create an account
2. Import your library

> Your data belongs to you.

\`\`\`ts
const greeting = 'Hello, world!';
\`\`\`

| Title        | Year |
| ------------ | ---- |
| Metropolis   | 1927 |
| Modern Times | 1936 |

---

That's all!
`.trim();

const LONG_TEXT = `
**Metropolis** is a 1927 German expressionist science-fiction film directed by *Fritz Lang*.

It is set in a futuristic city where wealthy industrialists rule from high-rise towers, while underground workers toil to operate the machines that power it.

The story follows Freder, the son of the city master, and Maria, a saintly figure to the workers, as they attempt to overcome the gulf separating the classes.

Filming took place over 17 months, and it is regarded as one of the first feature-length films of the genre.
`.trim();

const meta: Meta<StoryArgs> = {
    title: 'Core/Markdown',
    component: Markdown,
    argTypes: {
        text: { control: 'text' },
        inline: { control: 'boolean' },
        truncate: { control: 'boolean', description: 'Ignored for inline content.' },
        truncatedMaxLines: { control: { type: 'range', min: 1, max: 15, step: 1 } },
        truncatedShowMoreLabel: { control: 'text' },
        truncatedShowLessLabel: { control: 'text' },
        truncatedTogglePosition: { control: 'select', options: ['start', 'center', 'end'] },
    },
    args: {
        text: SHOWCASE,
        inline: false,
        truncate: false,
    },
    render: (args) => ({
        setup() {
            return () => (
                <Markdown
                    class="max-w-md"
                    text={args.text}
                    inline={args.inline}
                    truncate={args.truncate}
                    truncatedMaxLines={args.truncatedMaxLines}
                    truncatedShowMoreLabel={args.truncatedShowMoreLabel || undefined}
                    truncatedShowLessLabel={args.truncatedShowLessLabel || undefined}
                    truncatedTogglePosition={args.truncatedTogglePosition}
                />
            );
        },
    }),
};

export const Default: Story = {};

export const Inline: Story = {
    args: {
        text: 'Inline text with **bold**, *italic*, and [links](https://example.com).',
        inline: true,
    },
};

export const Truncated: Story = {
    args: { text: LONG_TEXT, truncate: true },
};

export const TruncatedCustomized: Story = {
    args: {
        text: LONG_TEXT,
        truncate: true,
        truncatedMaxLines: 6,
        truncatedShowMoreLabel: 'Read more',
        truncatedShowLessLabel: 'Read less',
        truncatedTogglePosition: 'start',
    },
};

export const WithActions: Story = {
    args: { text: 'You can [increment](#action:increment) or [reset](#action:reset) the counter.' },
    render: (args) => ({
        setup() {
            const count = ref(0);
            const actions = {
                increment: () => count.value++,
                reset: () => (count.value = 0),
            };

            return () => (
                <div>
                    <Markdown text={args.text} inline={args.inline} actions={actions} />
                    <p class="mt-2 text-sm">Count: {count.value}</p>
                </div>
            );
        },
    }),
};

export const WithSlots: Story = {
    args: {
        text: 'Added by **[[author]]** to the watchlist.\n\n[[banner]]\n\nUnknown slots, like [[this]], are kept.',
    },
    render: (args) => ({
        setup() {
            return () => (
                <Markdown class="max-w-md" text={args.text} inline={args.inline}>
                    {{
                        author: () => [<span class="text-links">Alice</span>],
                        banner: () => [<div class="border-divider rounded-md border p-4">Custom component</div>],
                    }}
                </Markdown>
            );
        },
    }),
};

export default meta;
