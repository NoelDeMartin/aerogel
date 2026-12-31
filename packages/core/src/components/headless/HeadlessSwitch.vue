<template>
    <div :class="rootClass">
        <label v-if="label" :for="expose.id" :class="labelClass">
            {{ label }}
        </label>
        <SwitchRoot
            :id="expose.id"
            ref="$rootRef"
            :name
            :model-value="expose.value.value"
            :aria-invalid="errors ? 'true' : 'false'"
            :aria-describedby="describedBy"
            v-bind="$attrs"
            :class="inputClass"
            @update:model-value="expose.update($event as T)"
        >
            <SwitchThumb :class="thumbClass" />
        </SwitchRoot>
        <HeadlessFormControlDescription :class="descriptionClass" />
        <HeadlessFormControlError :class="errorClass" />
    </div>
</template>

<script setup lang="ts" generic="T extends boolean = boolean">
import { getFormControlDescribedBy } from '@aerogel/core/components/contracts/FormControl';
import type {
    FormControlEmits,
    FormControlExpose,
    FormControlProps,
} from '@aerogel/core/components/contracts/FormControl';
import { exposeElementMethods } from '@aerogel/core/components/contracts/helpers';
import { onFormFocus } from '@aerogel/core/composables/onFormFocus';
import type FormController from '@aerogel/core/forms/FormController';
import { uuid } from '@noeldemartin/utils';
import { SwitchRoot, SwitchThumb } from 'reka-ui';
import { computed, inject, provide, readonly, ref, useTemplateRef, watchEffect } from 'vue';
import type { ComponentPublicInstance, HTMLAttributes } from 'vue';

import HeadlessFormControlDescription from './HeadlessFormControlDescription.vue';
import HeadlessFormControlError from './HeadlessFormControlError.vue';

defineOptions({ inheritAttrs: false });

const {
    name,
    label,
    description,
    modelValue,
    class: rootClass,
} = defineProps<
    FormControlProps<T> & {
        class?: HTMLAttributes['class'];
        labelClass?: HTMLAttributes['class'];
        inputClass?: HTMLAttributes['class'];
        thumbClass?: HTMLAttributes['class'];
        descriptionClass?: HTMLAttributes['class'];
        errorClass?: HTMLAttributes['class'];
    }
>();
const $root = useTemplateRef<ComponentPublicInstance>('$rootRef');
const $control = ref<HTMLElement | null>(null);
const emit = defineEmits<FormControlEmits>();
const form = inject<FormController | null>('form', null);
const errors = computed(() => {
    if (!form || !name) {
        return null;
    }

    return form.errors[name] ?? null;
});

const expose = {
    $control,
    id: `switch-${uuid()}`,
    name: computed(() => name),
    label: computed(() => label),
    description: computed(() => description),
    value: computed(() => {
        if (form && name) {
            return form.getFieldValue(name) as T;
        }

        return modelValue as T;
    }),
    errors: readonly(errors),
    required: computed(() => {
        if (!name || !form) {
            return;
        }

        return form.isFieldRequired(name);
    }),
    update(value) {
        if (form && name) {
            form.setFieldValue(name, value);

            return;
        }

        emit('update:modelValue', value);
    },
    ...exposeElementMethods(() => $control.value),
} satisfies FormControlExpose<T, HTMLElement>;

const describedBy = computed(() => getFormControlDescribedBy({ id: expose.id, errors: errors.value, description }));

provide('form-control', expose);
defineExpose(expose);

onFormFocus(
    {
        get name() {
            return name;
        },
    },
    () => $control.value?.focus(),
);
watchEffect(() => ($control.value = $root.value?.$el ?? null));
</script>
