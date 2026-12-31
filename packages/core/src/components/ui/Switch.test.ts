import { useForm } from '@aerogel/core/composables/useForm';
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vite-plus/test';
import { defineComponent, nextTick } from 'vue';
import { z } from 'zod';

import Form from './Form.vue';
import Switch from './Switch.vue';

describe('Switch', () => {
    it('updates form fields', async () => {
        // Arrange
        const { form, control } = mountFormSwitch();

        // Act
        await control.trigger('click');

        // Assert
        expect(form.terms).toBe(true);
        expect(control.attributes('aria-checked')).toBe('true');
    });

    it('links errors and descriptions', async () => {
        // Arrange
        const { form, wrapper, control } = mountFormSwitch();

        // Act
        form.submit();
        await nextTick();

        // Assert
        const describedBy = control.attributes('aria-describedby')?.split(' ') ?? [];
        const [error, description] = describedBy.map((id) => wrapper.find(`[id="${id}"]`));

        expect(describedBy).toHaveLength(2);
        expect(error?.text()).toContain('Error');
        expect(description?.text()).toBe('Read them first');
        expect(control.attributes('aria-invalid')).toBe('true');
    });

    it('focuses the field after changing its name', async () => {
        // Arrange
        const { form, wrapper, control } = mountFormSwitch();

        await wrapper.setProps({ name: 'newsletter' });

        // Act
        await form.focus('newsletter');

        // Assert
        expect(document.activeElement).toBe(control.element);
    });

    function mountFormSwitch() {
        const form = useForm({ terms: z.literal(true), newsletter: z.boolean() });
        const Host = defineComponent({
            components: { Form, Switch },
            props: { name: { type: String, default: 'terms' } },
            setup: () => ({ form }),
            template: '<Form :form><Switch :name label="Terms" description="Read them first" /></Form>',
        });
        const wrapper = mount(Host, { attachTo: document.body });

        return { form, wrapper, control: wrapper.find('[role="switch"]') };
    }
});
