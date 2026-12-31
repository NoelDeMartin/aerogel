<template>
    <SelectTrigger
        :id="select.id"
        ref="$controlRef"
        :aria-label="select.ariaLabel ?? undefined"
        :aria-invalid="select.errors ? 'true' : 'false'"
        :aria-describedby="select.errors ? `${select.id}-error` : undefined"
    >
        <slot>
            <HeadlessSelectValue :placeholder="select.placeholder" />
            <SelectIcon />
        </slot>
    </SelectTrigger>
</template>

<script setup lang="ts">
import type { SelectExpose } from '@aerogel/core/components/contracts/Select';
import { onFormFocus } from '@aerogel/core/composables/onFormFocus';
import { injectReactiveOrFail } from '@aerogel/core/utils';
import { SelectIcon, SelectTrigger } from 'reka-ui';
import { useTemplateRef, watchEffect } from 'vue';

import HeadlessSelectValue from './HeadlessSelectValue.vue';

const select = injectReactiveOrFail<SelectExpose>(
    'select',
    '<HeadlessSelectTrigger> must be a child of a <HeadlessSelect>',
);

const $control = useTemplateRef('$controlRef');

onFormFocus(select, () => $control.value?.$el?.focus());
watchEffect(() => (select.$control = $control.value?.$el ?? null));
</script>
