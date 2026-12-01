import type FormController from '@aerogel/core/forms/FormController';
import type { Nullable } from '@noeldemartin/utils';
import { inject, onUnmounted } from 'vue';

export function onFormFocus(input: { name: Nullable<string> }, listener: () => unknown): void {
    const form = inject<FormController | null>('form', null);
    const stop = form?.on('focus', (name) => input.name === name && listener());

    onUnmounted(() => stop?.());
}
