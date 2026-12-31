<template>
    <div class="flex w-full items-center gap-2 text-start">
        <IconPause v-if="paused" class="text-muted-text size-6 shrink-0" />
        <IconHourglass v-else-if="retryDelay" class="text-muted-text size-6 shrink-0" />
        <IconRefresh v-else class="size-6 shrink-0 animate-spin" :class="colorClass" />
        <span role="status" class="sr-only">{{ rateLimitAnnouncement }}</span>
        <div class="@container min-w-0 flex-1">
            <div class="flex flex-wrap items-baseline justify-between gap-x-2">
                <template v-if="retryDelay && !paused">
                    <Markdown
                        class="text-sm leading-7 tabular-nums @max-xs:hidden"
                        lang-key="ui.rateLimited"
                        lang-default="Too many requests, waiting {seconds}s..."
                        :lang-params="{ seconds: retryDelay }"
                    />
                    <Markdown
                        class="text-sm leading-7 tabular-nums @xs:hidden"
                        lang-key="ui.rateLimitedShort"
                        lang-default="Too many requests ({seconds}s)"
                        :lang-params="{ seconds: retryDelay }"
                    />
                </template>
                <Markdown v-else-if="label" class="@max-xs:text-sm! @max-xs:leading-7!" :text="label" />
                <Markdown
                    v-else
                    aria-hidden="true"
                    class="tabular-nums @max-xs:text-sm! @max-xs:leading-7!"
                    lang-key="ui.progress"
                    lang-default="{progress}% complete"
                    :lang-params="{ progress: Math.round(renderedProgress * 100) }"
                />
                <span v-if="renderedDetails" class="text-primary-text/70 tabular-nums @max-xs:text-xs @xs:text-sm">
                    {{ renderedDetails }}
                </span>
            </div>
            <ProgressBar
                v-if="job || typeof progress === 'number'"
                :aria-label="label ?? $td('ui.progressLabel', 'Progress')"
                :progress="renderedProgress"
                :class="barColorClass"
                filled-class="bg-current"
            />
        </div>
    </div>
</template>

<script setup lang="ts">
import Markdown from '@aerogel/core/components/ui/Markdown.vue';
import ProgressBar from '@aerogel/core/components/ui/ProgressBar.vue';
import { useCountdown } from '@aerogel/core/composables/useCountdown';
import { useJobProgress } from '@aerogel/core/composables/useJobProgress';
import { Lang, translateWithDefault } from '@aerogel/core/lang';
import type { Falsifiable } from '@aerogel/core/utils';
import type { Job } from 'soukai-bis';
import { computed } from 'vue';
import IconPause from '~icons/ic/baseline-pause';
import IconHourglass from '~icons/material-symbols/hourglass-top-rounded';
import IconRefresh from '~icons/zondicons/refresh';

const {
    job,
    progress,
    details,
    paused,
    colorClass = 'text-primary-accent',
} = defineProps<{
    job?: Falsifiable<Job>;
    progress?: number;
    label?: string;
    details?: string;
    paused?: boolean;
    colorClass?: string;
}>();

const { progress: jobProgress, count, stalled } = useJobProgress(() => job);
const retryDelay = useCountdown(() => (stalled.value?.reason === 'rate-limited' ? stalled.value.retryAt : null));
const renderedProgress = computed(() => progress ?? jobProgress.value);
const renderedDetails = computed(() => {
    if (typeof details === 'string' || !count.value) {
        return details;
    }

    return translateWithDefault('ui.progressCount', '{completed} of {total}', {
        completed: count.value.completed.toLocaleString(Lang.locale),
        total: count.value.total.toLocaleString(Lang.locale),
    });
});
const rateLimitAnnouncement = computed(() => {
    if (!retryDelay.value || paused) {
        return '';
    }

    return translateWithDefault('ui.rateLimitedStatus', 'Too many requests, waiting to retry');
});
const barColorClass = computed(() => (paused || retryDelay.value ? 'text-muted-text' : colorClass));
</script>
