<template>
    <Modal
        :title="$td('errors.report', 'Error report')"
        title-hidden
        close-hidden
        class="p-0"
        wrapper-class="sm:w-auto sm:min-w-lg sm:max-w-[80vw]"
    >
        <div class="px-4 pt-5 pb-4">
            <h2 class="flex justify-between gap-4">
                <div class="flex items-center gap-2">
                    <IconExclamationSolid class="size-5 text-red-600" />
                    <ErrorReportModalTitle
                        class="text-primary-text text-lg leading-6 font-semibold"
                        :report="activeReport"
                        :current-report="activeReportIndex + 1"
                        :total-reports="reports.length"
                    />
                    <span v-if="reports.length > 1" class="flex gap-0.5">
                        <Button
                            size="icon"
                            variant="ghost"
                            :disabled="activeReportIndex === 0"
                            :title="previousReportText"
                            @click="activeReportIndex--"
                        >
                            <IconCheveronLeft class="size-4" />
                            <span class="sr-only">{{ previousReportText }}</span>
                        </Button>
                        <Button
                            size="icon"
                            variant="ghost"
                            :disabled="activeReportIndex === reports.length - 1"
                            :title="nextReportText"
                            @click="activeReportIndex++"
                        >
                            <IconCheveronRight class="size-4" />
                            <span class="sr-only">{{ nextReportText }}</span>
                        </Button>
                    </span>
                </div>
                <ErrorReportModalButtons :report="activeReport" :reports class="gap-0.5" />
            </h2>
            <Markdown
                v-if="activeReport.description"
                :text="activeReport.description"
                class="text-gray-600 dark:text-gray-400"
            />
        </div>
        <div class="-mt-2 max-h-[75vh] overflow-auto bg-red-800/10">
            <pre class="p-4 text-xs text-red-800 dark:text-red-300" v-text="details" />
        </div>
    </Modal>
</template>

<script setup lang="ts">
import { useErrorReportModal } from '@aerogel/core/components/contracts/ErrorReportModal';
import type {
    ErrorReportModalExpose,
    ErrorReportModalProps,
} from '@aerogel/core/components/contracts/ErrorReportModal';
import Button from '@aerogel/core/components/ui/Button.vue';
import ErrorReportModalButtons from '@aerogel/core/components/ui/ErrorReportModalButtons.vue';
import ErrorReportModalTitle from '@aerogel/core/components/ui/ErrorReportModalTitle.vue';
import Markdown from '@aerogel/core/components/ui/Markdown.vue';
import Modal from '@aerogel/core/components/ui/Modal.vue';
import IconCheveronLeft from '~icons/zondicons/cheveron-left';
import IconCheveronRight from '~icons/zondicons/cheveron-right';
import IconExclamationSolid from '~icons/zondicons/exclamation-solid';

const props = defineProps<ErrorReportModalProps>();

const { activeReportIndex, details, nextReportText, previousReportText, activeReport } = useErrorReportModal(props);

defineExpose<ErrorReportModalExpose>();
</script>
