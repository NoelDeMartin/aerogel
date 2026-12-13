import { Button } from '@aerogel/core';
import type { Meta, StoryObj } from '@storybook/vue3-vite';

import Page from './Page.vue';
import PageDock from './PageDock.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    itemCount: number;
};

const meta: Meta<StoryArgs> = {
    title: 'Routing/PageDock',
    component: PageDock,
    parameters: { layout: 'fullscreen' },
    args: { itemCount: 3 },
    render: (args) => (
        <div class="flex min-h-screen flex-col">
            <Page title="Page with dock">
                <ul class="mt-4 flex flex-col gap-2">
                    {Array.from({ length: args.itemCount }, (_, index) => (
                        <li
                            key={index}
                            class="rounded-md border border-gray-200 px-4 py-3 text-sm dark:border-white/10"
                        >
                            Item {index + 1}
                        </li>
                    ))}
                </ul>
                <PageDock>
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-sm font-medium">3 selected</span>
                        <div class="flex items-center gap-2">
                            <Button size="small" variant="secondary">
                                Change status
                            </Button>
                            <Button size="small" variant="danger">
                                Delete
                            </Button>
                            <Button size="small" variant="ghost">
                                Done
                            </Button>
                        </div>
                    </div>
                </PageDock>
            </Page>
        </div>
    ),
};

export const Default: Story = {};

export const Scrollable: Story = {
    args: { itemCount: 30 },
};

export default meta;
