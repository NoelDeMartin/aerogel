<template>
    <HeadlessFormControl
        :ref="forwardRef"
        :label="label"
        :class="rootClasses"
        v-bind="props"
        @update:model-value="$emit('update:modelValue', $event)"
    >
        <HeadlessFormControlLabel :class="renderedLabelClasses" />
        <div :class="renderedWrapperClasses">
            <HeadlessFormControlInput v-bind="inputAttrs" :class="renderedInputClasses" />
            <div v-if="$control?.errors" class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                <IconExclamationSolid class="size-5 text-red-500" />
            </div>
        </div>
        <HeadlessFormControlDescription :class="renderedDescriptionClasses" />
        <HeadlessFormControlError :class="renderedErrorClasses" />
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
import IconExclamationSolid from '~icons/zondicons/exclamation-solid';

defineOptions({ inheritAttrs: false });
defineExpose<FormControlExpose<unknown, HTMLInputElement>>();
defineEmits<FormControlEmits>();

const { label, inputClass, wrapperClass, labelClass, descriptionClass, errorClass, ...props } = defineProps<
    FormControlProps & {
        inputClass?: HTMLAttributes['class'];
        wrapperClass?: HTMLAttributes['class'];
        labelClass?: HTMLAttributes['class'];
        descriptionClass?: HTMLAttributes['class'];
        errorClass?: HTMLAttributes['class'];
    }
>();
const { forwardRef, currentRef: $control } = useForwardExpose<InstanceType<typeof HeadlessFormControl>>();
const [inputAttrs, rootClasses] = useInputAttrs();
const renderedWrapperClasses = computed(() =>
    classes('relative rounded-md shadow-2xs', { 'mt-1': label }, wrapperClass),
);
const renderedLabelClasses = computed(() =>
    classes('block text-sm font-medium leading-6 text-primary-text', labelClass),
);
const renderedDescriptionClasses = computed(() =>
    classes('mt-2 text-sm text-gray-600 dark:text-gray-400', descriptionClass),
);
const renderedErrorClasses = computed(() => classes('mt-2 text-sm text-red-600 dark:text-red-400', errorClass));
const renderedInputClasses = computed(() =>
    classes(
        'block w-full rounded-md border-0 bg-surface py-1.5 ring-1 ring-inset focus:ring-2 focus:ring-inset sm:text-sm sm:leading-6',
        {
            'focus:ring-focus': !$control.value?.errors,
            'text-primary-text shadow-2xs ring-gray-900/10 dark:ring-white/15 placeholder:text-gray-400 dark:placeholder:text-gray-500':
                !$control.value?.errors,
            'pr-10 text-red-900 dark:text-red-300 ring-red-900/10 dark:ring-red-400/30 placeholder:text-red-300 dark:placeholder:text-red-400/50 focus:ring-red-500':
                $control.value?.errors,
        },
        inputClass,
    ),
);
</script>
