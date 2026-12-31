<template>
    <HeadlessToast :variant :class="renderedClasses">
        <Markdown v-if="message" :text="message" inline />

        <Button v-for="(action, key) of actions" :key :action :variant :as="HeadlessToastAction" />
    </HeadlessToast>
</template>

<script setup lang="ts">
import type { ToastExpose, ToastProps } from '@aerogel/core/components/contracts/Toast';
import HeadlessToast from '@aerogel/core/components/headless/HeadlessToast.vue';
import HeadlessToastAction from '@aerogel/core/components/headless/HeadlessToastAction.vue';
import Button from '@aerogel/core/components/ui/Button.vue';
import Markdown from '@aerogel/core/components/ui/Markdown.vue';
import { variantClasses } from '@aerogel/core/utils/classes';
import type { Variants } from '@aerogel/core/utils/classes';
import { computed } from 'vue';
import type { HTMLAttributes } from 'vue';

const { class: baseClasses, variant = 'secondary' } = defineProps<ToastProps & { class?: HTMLAttributes['class'] }>();
const renderedClasses = computed(() =>
    variantClasses<Variants<Pick<ToastProps, 'variant'>>>(
        { baseClasses, variant },
        {
            baseClasses: 'flex items-center gap-2 rounded-md p-2 ring-1 shadow-lg border-divider',
            variants: {
                variant: {
                    secondary:
                        'bg-gray-900 text-white ring-black dark:bg-surface dark:text-primary-text dark:ring-white/10',
                    danger: 'bg-danger-50 text-danger-900 ring-danger-100 dark:bg-danger-950 dark:text-danger-200 dark:ring-danger-900',
                    warning:
                        'bg-warning-50 text-warning-900 ring-warning-100 dark:bg-warning-950 dark:text-warning-200 dark:ring-warning-900',
                },
            },
            defaultVariants: {
                variant: 'secondary',
            },
        },
    ),
);

defineExpose<ToastExpose>();
</script>
