<template>
    <HeadlessSwitch
        :ref="forwardRef"
        class="flex flex-row flex-wrap items-center gap-1"
        description-class="w-full text-sm text-muted-text"
        error-class="w-full text-sm text-danger-600 dark:text-danger-400"
        input-class="disabled:opacity-50 disabled:cursor-not-allowed data-[state=checked]:bg-primary-600 data-[state=unchecked]:bg-field-border relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:ring-2 focus:ring-focus focus:ring-offset-2 focus:ring-offset-background focus:outline-hidden"
        thumb-class="data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0 pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out"
    />
</template>

<script setup lang="ts">
import type { FormControlExpose } from '@aerogel/core/components/contracts/FormControl';
import HeadlessSwitch from '@aerogel/core/components/headless/HeadlessSwitch.vue';
import { useForwardExpose } from '@aerogel/core/composables/useForwardExpose';

defineExpose<FormControlExpose<boolean, HTMLButtonElement>>();

const { forwardRef } = useForwardExpose();
</script>
