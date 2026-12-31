<template>
    <Button
        v-if="$errors.logs.length > 0"
        size="icon"
        variant="ghost"
        :title="$td('errors.viewLogs', 'View error logs')"
        @click="$ui.modal(ErrorLogsModal)"
    >
        <IconWarning class="text-danger-500 size-6" />
        <span class="sr-only">{{ $td('errors.viewLogs', 'View error logs') }}</span>
    </Button>
</template>

<script setup lang="ts">
import Button from '@aerogel/core/components/ui/Button.vue';
import ErrorLogsModal from '@aerogel/core/components/ui/ErrorLogsModal.vue';
import IconWarning from '~icons/ion/warning';
</script>
