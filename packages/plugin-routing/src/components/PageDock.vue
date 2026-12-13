<template>
    <div class="min-h-4 grow" aria-hidden="true" />
    <div :class="renderedClasses" v-bind="$attrs">
        <slot />
    </div>
</template>

<script setup lang="ts">
import { classes } from '@aerogel/core';
import { computed } from 'vue';
import type { HTMLAttributes } from 'vue';

defineOptions({ inheritAttrs: false });

const { class: rootClasses } = defineProps<{ class?: HTMLAttributes['class'] }>();
const renderedClasses = computed(() =>
    classes(
        'sticky bottom-[max(--spacing(3),env(safe-area-inset-bottom))] z-10 mx-auto w-full',
        'max-w-[calc(var(--breakpoint-content)-2*var(--spacing-edge))] rounded-xl bg-surface px-4 py-2.5',
        'ring-1 ring-black/8 sm:bottom-[max(--spacing(4),env(safe-area-inset-bottom))] dark:ring-white/12',
        rootClasses,
    ),
);
</script>
