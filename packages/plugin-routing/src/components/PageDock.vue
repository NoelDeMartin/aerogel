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
        'sticky bottom-0 z-10 -mx-edge border-t border-gray-200 bg-background px-edge pt-3',
        'pb-[max(--spacing(3),env(safe-area-inset-bottom))] dark:border-white/10',
        rootClasses,
    ),
);
</script>
