import { arrayFilter } from '@noeldemartin/utils';
import type { Nullable } from '@noeldemartin/utils';
import type { ComputedRef, DeepReadonly, Ref, UnwrapNestedRefs } from 'vue';

import type { ElementMethods } from './helpers';

export interface FormControlProps<T = unknown> {
    name?: string;
    label?: string;
    description?: string;
    modelValue?: T;
}

export interface FormControlEmits<T = unknown> {
    'update:modelValue': [value: T];
}

export interface FormControlExpose<
    T = unknown,
    TControlElement extends HTMLElement = HTMLElement,
> extends ElementMethods {
    $control: Ref<TControlElement | null>;
    id: string;
    name: ComputedRef<Nullable<string>>;
    label: ComputedRef<Nullable<string>>;
    description: ComputedRef<Nullable<string | boolean>>;
    value: ComputedRef<T>;
    required: ComputedRef<Nullable<boolean>>;
    errors: DeepReadonly<Ref<Nullable<string[]>>>;
    update(value: T): void;
}

export function getFormControlDescribedBy(
    control: Pick<UnwrapNestedRefs<FormControlExpose>, 'id' | 'errors' | 'description'>,
): string | undefined {
    const ids = arrayFilter([
        control.errors && `${control.id}-error`,
        control.description && `${control.id}-description`,
    ]);

    return ids.join(' ') || undefined;
}
