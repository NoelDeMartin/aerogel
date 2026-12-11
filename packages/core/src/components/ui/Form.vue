<template>
    <form :id="renderedId" @submit.prevent="form ? form.submit() : $emit('submit')">
        <slot />
    </form>
</template>

<script setup lang="ts">
import type FormController from '@aerogel/core/forms/FormController';
import type { AcceptRefs } from '@aerogel/core/utils/vue';
import { computed, provide, useId, watchEffect } from 'vue';

let offSubmit: (() => void) | undefined;
const { form, id } = defineProps<{ form?: FormController; id?: string }>();
const emit = defineEmits<{ submit: [] }>();
const defaultId = useId();
const renderedId = computed(() => id ?? defaultId);

watchEffect((onCleanup) => {
    offSubmit?.();
    offSubmit = form?.on('submit', () => emit('submit'));

    onCleanup(() => offSubmit?.());
});

provide('form', form);
defineExpose<AcceptRefs<{ id: string }>>({ id: renderedId });
</script>
