<template>
    <div
        role="progressbar"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-label="$td('ui.progressLabel', 'Progress')"
        :aria-valuenow="Math.min(percentage, 100)"
        :aria-valuetext="$td('ui.progress', '{progress}% complete', { progress: percentage })"
        class="relative mt-1 h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-white/10"
    >
        <div :class="filledClasses" :style="`transform:translateX(-${(1 - renderedProgress) * 100}%)`" />
        <div
            v-if="overflowWidthPercentage"
            :class="overflowClasses"
            :style="{ width: `${overflowWidthPercentage}%` }"
        />
    </div>
</template>

<script setup lang="ts">
import { useJobProgress } from '@aerogel/core/composables/useJobProgress';
import type { Falsifiable } from '@aerogel/core/utils';
import { classes } from '@aerogel/core/utils/classes';
import type { Job } from 'soukai-bis';
import { computed } from 'vue';

const { filledClass, overflowClass, progress, job } = defineProps<{
    filledClass?: string;
    overflowClass?: string;
    progress?: number;
    job?: Falsifiable<Job>;
}>();

const { progress: jobProgress } = useJobProgress(() => job);
const filledClasses = computed(() =>
    classes('size-full transition-transform duration-500 rounded-r-full ease-linear bg-primary-accent', filledClass),
);
const overflowClasses = computed(() =>
    classes(
        'absolute inset-y-0 right-0 size-full rounded-r-full',
        'bg-primary-900 transition-[width] duration-500 ease-linear',
        overflowClass,
    ),
);
const renderedProgress = computed(() => {
    if (typeof progress === 'number') {
        return progress;
    }

    return jobProgress.value;
});
const percentage = computed(() => Math.round(renderedProgress.value * 100));
const overflowWidthPercentage = computed(() =>
    renderedProgress.value > 1 ? 100 * ((renderedProgress.value - 1) / renderedProgress.value) : null,
);
</script>
