<template>
    <HeadlessSelectTrigger :class="renderedClasses">
        <HeadlessSelectValue class="col-start-1 row-start-1 truncate pr-6" />
        <IconCheveronDown
            class="text-muted-text col-start-1 row-start-1 size-5 self-center justify-self-end sm:size-4"
        />
        <div v-if="select?.errors" class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
            <IconExclamationSolid class="text-danger-500 size-5" />
        </div>
    </HeadlessSelectTrigger>
</template>

<script setup lang="ts">
import type { SelectExpose } from '@aerogel/core/components/contracts/Select';
import HeadlessSelectTrigger from '@aerogel/core/components/headless/HeadlessSelectTrigger.vue';
import HeadlessSelectValue from '@aerogel/core/components/headless/HeadlessSelectValue.vue';
import { injectReactiveOrFail } from '@aerogel/core/utils';
import { classes } from '@aerogel/core/utils/classes';
import { computed } from 'vue';
import type { HTMLAttributes } from 'vue';
import IconCheveronDown from '~icons/zondicons/cheveron-down';
import IconExclamationSolid from '~icons/zondicons/exclamation-solid';

const { class: rootClasses } = defineProps<{ class?: HTMLAttributes['class'] }>();
const select = injectReactiveOrFail<SelectExpose>('select', '<SelectTrigger> must be a child of a <Select>');
const renderedClasses = computed(() =>
    classes(
        'relative grid w-full cursor-default grid-cols-1 rounded-md bg-surface py-1.5 pr-2 pl-3 text-left outline-1 -outline-offset-1',
        'focus:outline-2 focus:-outline-offset-2 sm:text-sm/6',
        {
            'mt-1': select.label,
            'outline-field-border focus:outline-focus data-[state=open]:outline-focus': !select.errors,
            'text-primary-text shadow-2xs placeholder:text-muted-text': !select.errors,
            'outline-danger-600 dark:outline-danger-400 pr-10 text-danger-900 dark:text-danger-300 placeholder:text-danger-600 dark:placeholder:text-danger-400':
                select.errors,
            'focus:outline-danger-500 data-[state=open]:outline-danger-500': select.errors,
        },
        rootClasses,
    ),
);
</script>
