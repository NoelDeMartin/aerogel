<template>
    <Modal
        :title="message ?? $td('ui.processing', 'Processing...')"
        class="flex flex-col items-center justify-center p-6"
        persistent
        title-hidden
    >
        <span class="text-primary-text font-medium" aria-hidden="true">
            {{ message ?? $td('ui.processing', 'Processing...') }}
        </span>
        <ProgressStatus :job class="mt-4" />
        <Button
            v-if="job"
            variant="outline"
            class="mt-4"
            :disabled="cancelling"
            @click="((cancelling = true), job.cancel())"
        >
            {{ cancelling ? $td('ui.cancelling', 'Cancelling...') : $td('ui.cancel', 'Cancel') }}
        </Button>
    </Modal>
</template>

<script setup lang="ts">
import type {
    JobProgressModalExpose,
    JobProgressModalProps,
} from '@aerogel/core/components/contracts/JobProgressModal';
import Button from '@aerogel/core/components/ui/Button.vue';
import Modal from '@aerogel/core/components/ui/Modal.vue';
import ProgressStatus from '@aerogel/core/components/ui/ProgressStatus.vue';
import { ref } from 'vue';

defineProps<JobProgressModalProps>();
defineExpose<JobProgressModalExpose>();

const cancelling = ref(false);
</script>
