<template>
    <span v-if="count" class="text-primary-text/70 text-sm tabular-nums">
        {{
            $td('ui.progressCount', '{completed} of {total}', {
                completed: count.completed.toLocaleString($lang.locale),
                total: count.total.toLocaleString($lang.locale),
            })
        }}
    </span>
</template>

<script setup lang="ts">
import { useJobProgress } from '@aerogel/core/composables/useJobProgress';
import type { Falsifiable } from '@aerogel/core/utils';
import type { Job } from 'soukai-bis';

const { job } = defineProps<{ job?: Falsifiable<Job> }>();
const { count } = useJobProgress(() => job);
</script>
