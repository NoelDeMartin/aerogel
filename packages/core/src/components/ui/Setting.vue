<template>
    <div class="mt-4 flex gap-x-4" :class="{ 'flex-col': layout === 'vertical', 'pl-4': titleHeadingLevel === 4 }">
        <div class="grow">
            <component :is="titleTag" :id="titleId" :class="titleClasses">
                {{ title }}
            </component>
            <Markdown v-if="description" :text="description" class="mt-1 text-sm text-gray-500 dark:text-gray-400" />
        </div>

        <div :class="renderedRootClass">
            <slot />
        </div>
    </div>
</template>

<script setup lang="ts">
import Markdown from '@aerogel/core/components/ui/Markdown.vue';
import { classes } from '@aerogel/core/utils';
import { computed } from 'vue';
import type { HTMLAttributes } from 'vue';

const {
    layout = 'horizontal',
    class: rootClass,
    titleHeadingLevel = 3,
} = defineProps<{
    title: string;
    titleId?: string;
    titleHeadingLevel?: 3 | 4;
    description?: string;
    class?: HTMLAttributes['class'];
    layout?: 'vertical' | 'horizontal';
}>();
const renderedRootClass = computed(() => classes('flex flex-col justify-center gap-1', rootClass));
const titleTag = computed(() => `h${titleHeadingLevel}`);
const titleClasses = computed(() => {
    return titleHeadingLevel === 4
        ? 'text-sm font-semibold text-gray-700 dark:text-gray-300'
        : 'text-sm font-semibold md:text-base';
});
</script>
