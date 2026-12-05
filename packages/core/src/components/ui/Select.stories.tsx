import { useForm } from '@aerogel/core/composables/useForm';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { z } from 'zod';

import Button from './Button.vue';
import Form from './Form.vue';
import Select from './Select.vue';
import SelectLabel from './SelectLabel.vue';
import SelectOptions from './SelectOptions.vue';
import SelectTrigger from './SelectTrigger.vue';

const options = ['English', 'Spanish', 'Catalan', 'Japanese'];

type Story = StoryObj<typeof meta>;

const meta: Meta = {
    title: 'Core/Select',
};

export const Default: Story = {
    render: () => ({
        setup() {
            const form = useForm({
                language: z.string().default('English'),
            });

            return () => (
                <Form form={form} class="max-w-sm">
                    <Select name="language" label="Language" options={options} />
                </Form>
            );
        },
    }),
};

export const Error: Story = {
    render: () => ({
        setup() {
            const form = useForm({
                language: z.string().default('English'),
            });

            form.setFieldErrors('language', ['This language is not supported.']);

            return () => (
                <Form form={form} class="max-w-sm">
                    <Select name="language" label="Language" options={options} />
                </Form>
            );
        },
    }),
};

export const Ghost: Story = {
    render: () => ({
        setup() {
            const form = useForm({
                language: z.string().default('English'),
            });

            return () => (
                <Form form={form} class="max-w-sm">
                    <Select name="language" options={options} class="flex items-center justify-between gap-4">
                        <SelectLabel>Language</SelectLabel>
                        <Button variant="ghost" as={SelectTrigger} class="grid w-auto outline-none" />
                        <SelectOptions />
                    </Select>
                </Form>
            );
        },
    }),
};

export default meta;
