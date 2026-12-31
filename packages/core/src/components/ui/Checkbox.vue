<template>
    <HeadlessFormControl
        :ref="forwardRef"
        :class="renderedClasses"
        v-bind="props"
        @update:model-value="$emit('update:modelValue', $event)"
    >
        <div class="flex h-6 items-center">
            <HeadlessFormControlInput v-bind="inputAttrs" type="checkbox" :class="renderedInputClasses" />
        </div>
        <div v-if="$slots.default || label || description" :class="renderedLabelClasses">
            <HeadlessFormControlLabel v-if="$slots.default || label" class="text-primary-text">
                <slot>{{ label }}</slot>
            </HeadlessFormControlLabel>
            <HeadlessFormControlDescription class="text-muted-text text-sm" />
            <HeadlessFormControlError class="text-danger-600 dark:text-danger-400" />
        </div>
    </HeadlessFormControl>
</template>

<script setup lang="ts">
import type {
    FormControlEmits,
    FormControlExpose,
    FormControlProps,
} from '@aerogel/core/components/contracts/FormControl';
import HeadlessFormControl from '@aerogel/core/components/headless/HeadlessFormControl.vue';
import HeadlessFormControlDescription from '@aerogel/core/components/headless/HeadlessFormControlDescription.vue';
import HeadlessFormControlError from '@aerogel/core/components/headless/HeadlessFormControlError.vue';
import HeadlessFormControlInput from '@aerogel/core/components/headless/HeadlessFormControlInput.vue';
import HeadlessFormControlLabel from '@aerogel/core/components/headless/HeadlessFormControlLabel.vue';
import { useForwardExpose } from '@aerogel/core/composables/useForwardExpose';
import { useInputAttrs } from '@aerogel/core/composables/useInputAttrs';
import { classes } from '@aerogel/core/utils/classes';
import { computed } from 'vue';
import type { HTMLAttributes } from 'vue';

defineOptions({ inheritAttrs: false });
defineExpose<FormControlExpose<unknown, HTMLInputElement>>();
defineEmits<FormControlEmits>();

const { inputClass, labelClass, ...props } = defineProps<
    FormControlProps & { inputClass?: HTMLAttributes['class']; labelClass?: HTMLAttributes['class'] }
>();

const { forwardRef, currentRef: $control } = useForwardExpose<InstanceType<typeof HeadlessFormControl>>();
const [inputAttrs, rootClasses] = useInputAttrs();
const renderedClasses = computed(() => classes('relative flex items-start', rootClasses.value));
const renderedInputClasses = computed(() =>
    classes(
        'size-4 rounded text-primary-600 not-checked:hover:bg-gray-200 dark:not-checked:bg-white/5 dark:not-checked:hover:bg-white/15 checked:hover:text-primary-500 checked:border-0',
        {
            'border-field-border focus:ring-focus': !$control.value?.errors,
            'border-danger-400 border-2 focus:ring-danger-600': $control.value?.errors,
        },
        inputClass,
    ),
);
const renderedLabelClasses = computed(() => classes('ml-2 text-sm leading-6', labelClass));
</script>
