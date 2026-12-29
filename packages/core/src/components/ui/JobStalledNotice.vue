<template>
    <p v-if="retryDelay" class="text-primary-text/70 text-sm tabular-nums">
        {{ $td('ui.rateLimited', 'Too many requests, continuing in {seconds}s...', { seconds: retryDelay }) }}
    </p>
</template>

<script setup lang="ts">
import { useCountdown } from '@aerogel/core/composables/useCountdown';
import { useJobProgress } from '@aerogel/core/composables/useJobProgress';
import type { Falsifiable } from '@aerogel/core/utils';
import type { Job } from 'soukai-bis';

const { job } = defineProps<{ job?: Falsifiable<Job> }>();
const { stalled } = useJobProgress(() => job);
const retryDelay = useCountdown(() => (stalled.value?.reason === 'rate-limited' ? stalled.value.retryAt : null));
</script>
