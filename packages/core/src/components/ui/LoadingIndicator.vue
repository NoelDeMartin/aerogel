<template>
    <div role="status" data-loading-indicator :class="renderedClasses">
        <IconDots class="text-primary-accent size-full motion-reduce:hidden" />
        <span class="text-muted-text text-sm motion-safe:sr-only">
            {{ label ?? $td('ui.loading', 'Loading') }}
        </span>
    </div>
</template>

<script setup lang="ts">
import { classes } from '@aerogel/core/utils/classes';
import { computed } from 'vue';
import type { HTMLAttributes } from 'vue';
import IconDots from '~icons/svg-spinners/3-dots-scale-middle';

const { class: rootClasses } = defineProps<{ label?: string; class?: HTMLAttributes['class'] }>();
const renderedClasses = computed(() => classes('flex h-8 w-full items-center justify-center', rootClasses));
</script>
