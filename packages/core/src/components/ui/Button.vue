<template>
    <HeadlessButton
        :ref="forwardRef"
        :class="renderedClasses"
        :disabled="disabled || loading"
        v-bind="props"
        @click="$emit('click', $event)"
    >
        <IconSpinner v-if="loading" class="size-4 shrink-0" />
        <slot />
    </HeadlessButton>
</template>

<script setup lang="ts">
import type { ButtonEmits, ButtonProps } from '@aerogel/core/components/contracts/Button';
import type { ElementMethods } from '@aerogel/core/components/contracts/helpers';
import HeadlessButton from '@aerogel/core/components/headless/HeadlessButton.vue';
import { useForwardExpose } from '@aerogel/core/composables/useForwardExpose';
import { variantClasses } from '@aerogel/core/utils/classes';
import type { Variants } from '@aerogel/core/utils/classes';
import { computed } from 'vue';
import IconSpinner from '~icons/svg-spinners/90-ring-with-bg';

defineExpose<ElementMethods>();

const { class: baseClasses, size, variant, disabled, loading, ...props } = defineProps<ButtonProps>();
const { forwardRef } = useForwardExpose();

// prettier-ignore
const renderedClasses = computed(() => variantClasses<Variants<Pick<ButtonProps, 'size' | 'variant' | 'disabled' | 'loading'>>>(
    { baseClasses, variant, size, disabled: disabled || loading, loading },
    {
        baseClasses: 'clickable focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
        variants: {
            variant: {
                default: 'bg-primary-600 text-white focus-visible:outline-focus',
                secondary: 'bg-background text-primary-text ring-gray-300 dark:ring-white/20',
                danger: 'bg-red-600 text-white focus-visible:outline-red-600',
                warning: 'bg-yellow-600 text-white focus-visible:outline-yellow-600',
                ghost: 'bg-transparent shadow-none',
                outline: 'bg-transparent text-primary-accent ring-primary-accent',
                link: 'text-links',
            },
            size: {
                small: 'text-xs min-h-6',
                default: 'text-sm min-h-8',
                large: 'text-base min-h-10',
                icon: 'rounded-full p-2.5',
            },
            disabled: {
                false: null,
                true: 'opacity-50 cursor-not-allowed',
            },
            loading: {
                false: null,
                true: null,
            },
        },
        compoundVariants: [
            {
                variant: ['default', 'secondary', 'danger', 'warning', 'ghost', 'outline'],
                class: 'flex items-center justify-center gap-1 font-medium',
            },
            {
                variant: ['default', 'danger', 'warning'],
                class: 'shadow-sm',
            },
            {
                variant: ['secondary', 'outline'],
                class: 'ring-1 ring-inset',
            },
            {
                variant: ['default', 'secondary', 'danger', 'warning', 'ghost', 'outline'],
                size: 'small',
                class: 'rounded px-2 py-1',
            },
            {
                variant: ['default', 'secondary', 'danger', 'warning', 'ghost', 'outline'],
                size: 'default',
                class: 'rounded-md px-2.5 py-1.5',
            },
            {
                variant: ['default', 'secondary', 'danger', 'warning', 'ghost', 'outline'],
                size: 'large',
                class: 'rounded-md px-3 py-2',
            },
            {
                variant: 'default',
                disabled: false,
                class: 'hover:bg-primary-500',
            },
            {
                variant: ['secondary', 'ghost', 'outline'],
                disabled: false,
                class: 'hover:bg-hover',
            },
            {
                variant: 'danger',
                disabled: false,
                class: 'hover:bg-red-500',
            },
            {
                variant: 'link',
                disabled: false,
                class: 'hover:underline',
            },
            {
                variant: 'link',
                loading: true,
                class: 'inline-flex items-center justify-center gap-1',
            },
            {
                variant: 'link',
                size: 'small',
                class: 'leading-6',
            },
            {
                variant: 'link',
                size: 'default',
                class: 'leading-8',
            },
            {
                variant: 'link',
                size: 'large',
                class: 'leading-10',
            },
        ],
        defaultVariants: {
            variant: 'default',
            size: 'default',
            disabled: false,
            loading: false,
        },
    },
));

defineEmits<ButtonEmits>();
</script>
