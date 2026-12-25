<template>
    <div class="mt-4 flex items-center gap-2">
        <IconPause v-if="status.paused" class="mt-0.5 size-6 shrink-0 self-start text-gray-500 dark:text-gray-400" />
        <IconRefresh v-else class="mt-0.5 size-6 shrink-0 animate-spin self-start text-green-500" />
        <div class="flex w-full flex-col">
            <div class="flex flex-wrap items-baseline justify-between gap-x-2">
                <Markdown :text="status.label" />
                <span v-if="status.details" class="text-primary-text/70 text-sm tabular-nums">
                    {{ status.details }}
                </span>
            </div>
            <ProgressBar v-if="!status.paused" :progress="status.progress" filled-class="bg-green-500" />
        </div>
    </div>
</template>

<script setup lang="ts">
import { Markdown, ProgressBar } from '@aerogel/core';
import type { CustomSyncStatus } from '@aerogel/plugin-local-first/services/LocalFirst';
import IconPause from '~icons/ic/baseline-pause';
import IconRefresh from '~icons/zondicons/refresh';

defineProps<{ status: CustomSyncStatus }>();
</script>
