<template>
    <HeadlessComboboxInput
        :class="combobox.multiple ? renderedMultiInputClasses : renderedSingleClasses"
        :anchor-class="combobox.multiple ? renderedMultiClasses : undefined"
        @focus="$emit('focus')"
        @blur="$emit('blur')"
        @change="$emit('change')"
    >
        <template v-if="combobox.multiple" #chips="{ items, remove }">
            <span
                v-for="(item, index) in items"
                :key="index"
                class="bg-surface-muted text-secondary-text inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium"
            >
                <span>{{ combobox.renderOption(item) }}</span>
                <button
                    type="button"
                    tabindex="-1"
                    :title="$td('ui.remove', 'Remove')"
                    class="text-muted-text hover:text-primary-text cursor-pointer focus:outline-hidden"
                    @click.stop="remove(item)"
                >
                    <IconClose class="size-2.5" />
                    <span class="sr-only">{{
                        $td('ui.removeItem', 'Remove {item}', { item: combobox.renderOption(item) })
                    }}</span>
                </button>
            </span>
        </template>

        <div v-if="combobox.errors" class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
            <IconExclamationSolid class="text-danger-500 size-5" />
        </div>
    </HeadlessComboboxInput>
</template>

<script setup lang="ts">
import type { ComboboxExpose } from '@aerogel/core/components/contracts/Combobox';
import { classes, injectReactiveOrFail } from '@aerogel/core/utils';
import { computed } from 'vue';
import IconClose from '~icons/zondicons/close';
import IconExclamationSolid from '~icons/zondicons/exclamation-solid';

import HeadlessComboboxInput from '../headless/HeadlessComboboxInput.vue';

defineEmits<{ focus: []; change: []; blur: [] }>();

const combobox = injectReactiveOrFail<ComboboxExpose>('combobox', '<ComboboxTrigger> must be a child of a <Combobox>');

const renderedSingleClasses = computed(() =>
    classes(
        'block w-full rounded-md border-0 bg-surface py-1.5 ring-1 ring-inset focus:ring-2 focus:ring-inset sm:text-sm sm:leading-6',
        {
            'mt-1': combobox.label,
            'focus:ring-focus': !combobox.errors,
            'text-primary-text shadow-2xs ring-field-border placeholder:text-muted-text': !combobox.errors,
            'pr-10 text-danger-900 dark:text-danger-300 ring-danger-600 dark:ring-danger-400 placeholder:text-danger-600 dark:placeholder:text-danger-400 focus:ring-danger-500':
                combobox.errors,
        },
    ),
);

const renderedMultiClasses = computed(() =>
    classes(
        'relative flex min-h-[38px] w-full flex-wrap items-center gap-1.5 rounded-md border-0 bg-surface px-2.5 py-1 ring-1 ring-inset focus-within:ring-2 focus-within:ring-inset sm:text-sm sm:leading-6 cursor-text',
        {
            'mt-1': combobox.label,
            'focus-within:ring-focus': !combobox.errors,
            'text-primary-text shadow-2xs ring-field-border': !combobox.errors,
            'pr-10 text-danger-900 dark:text-danger-300 ring-danger-600 dark:ring-danger-400 focus-within:ring-danger-500':
                combobox.errors,
        },
    ),
);

const renderedMultiInputClasses =
    'min-w-16 flex-1 border-0 bg-transparent p-0 text-primary-text placeholder:text-muted-text focus:outline-hidden focus:ring-0 sm:text-sm sm:leading-6';
</script>
