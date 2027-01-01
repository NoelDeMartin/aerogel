<template>
    <DropdownMenuItem :class="renderedClasses" v-bind="props" @select="$emit('select')">
        <slot />
    </DropdownMenuItem>
</template>

<script setup lang="ts">
import { classes } from '@aerogel/core/utils';
import { DropdownMenuItem } from 'reka-ui';
import type { PrimitiveProps } from 'reka-ui';
import { computed } from 'vue';
import type { HTMLAttributes } from 'vue';

defineEmits<{ select: [] }>();

const { class: rootClass, ...props } = defineProps<
    { class?: HTMLAttributes['class']; disabled?: boolean } & PrimitiveProps
>();
const renderedClasses = computed(() =>
    classes(
        'flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-primary-text data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-muted',
        rootClass,
    ),
);
</script>
