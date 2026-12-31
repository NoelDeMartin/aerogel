<template>
    <HeadlessSelect :ref="forwardRef" v-bind="$props" @update:model-value="$emit('update:modelValue', $event)">
        <SelectLabel />
        <slot>
            <SelectTrigger />
            <HeadlessSelectError class="text-danger-600 dark:text-danger-400 mt-2 text-sm" />
            <SelectOptions />
        </slot>
    </HeadlessSelect>
</template>

<script setup lang="ts" generic="T">
import type { SelectEmits, SelectExpose, SelectProps } from '@aerogel/core/components/contracts/Select';
import HeadlessSelect from '@aerogel/core/components/headless/HeadlessSelect.vue';
import { useForwardExpose } from '@aerogel/core/composables/useForwardExpose';

import HeadlessSelectError from '../headless/HeadlessSelectError.vue';
import SelectLabel from './SelectLabel.vue';
import SelectOptions from './SelectOptions.vue';
import SelectTrigger from './SelectTrigger.vue';

defineProps<SelectProps<T>>();
defineEmits<SelectEmits<T>>();
defineExpose<SelectExpose<T, HTMLButtonElement>>();

const { forwardRef } = useForwardExpose();
</script>
