import { waitUntilStorySettled } from '@aerogel/storybook';
import { after } from '@noeldemartin/utils';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { expect, screen } from 'storybook/test';
import { onMounted, ref } from 'vue';
import type { VNode } from 'vue';

type Story = StoryObj<typeof meta>;

const meta: Meta = {
    title: 'Storybook/StorySettling',
    tags: ['!autodocs', '!dev'],
    async play() {
        await waitUntilStorySettled();
        await expect(screen.getByText('Ready')).toBeVisible();
    },
};

function renderDelayed(render: (ready: boolean) => VNode): Story['render'] {
    return () => ({
        setup() {
            const ready = ref(false);

            onMounted(async () => {
                await after({ ms: 1000 });

                ready.value = true;
            });

            return () => render(ready.value);
        },
    });
}

function addUnrelatedElement(): () => void {
    const element = document.createElement('div');

    element.style.height = '100px';
    document.body.append(element);

    return () => element.remove();
}

export const DelayedContent: Story = {
    render: renderDelayed((ready) => <div>{ready && <p>Ready</p>}</div>),
};

export const HiddenContent: Story = {
    render: renderDelayed((ready) => <p style={{ visibility: ready ? 'visible' : 'hidden' }}>Ready</p>),
};

export const UnrelatedContent: Story = {
    beforeEach: addUnrelatedElement,
    render: renderDelayed((ready) => <div>{ready && <p>Ready</p>}</div>),
};

export default meta;
