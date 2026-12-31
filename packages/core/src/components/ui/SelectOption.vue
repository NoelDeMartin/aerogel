<template>
    <HeadlessSelectOption :class="renderedWrapperClasses" :value>
        <div :class="renderedInnerClasses">
            <slot />
        </div>
    </HeadlessSelectOption>
</template>

<script setup lang="ts">
import HeadlessSelectOption from '@aerogel/core/components/headless/HeadlessSelectOption.vue';
import { classes } from '@aerogel/core/utils';
import type { AcceptableValue } from 'reka-ui';
import { computed } from 'vue';
import type { HTMLAttributes } from 'vue';

const { class: wrapperClass, innerClass } = defineProps<{
    value: AcceptableValue;
    class?: HTMLAttributes['class'];
    innerClass?: HTMLAttributes['class'];
}>();
const renderedWrapperClasses = computed(() => classes('group p-1 outline-none', wrapperClass));
const renderedInnerClasses = computed(() =>
    classes(
        'relative flex max-w-[calc(100vw-2rem)] cursor-pointer items-center truncate rounded-md gap-2 px-2 py-1 text-sm select-none *:truncate group-data-[highlighted]:bg-surface-muted group-data-[state=checked]:font-semibold group-data-[disabled]:opacity-50 group-data-[state=unchecked]:text-muted-text',
        innerClass,
    ),
);
</script>
