<template>
    <main :class="renderedRootClasses">
        <PageTitle v-if="title">
            {{ title }}
        </PageTitle>
        <slot />
    </main>
</template>

<script setup lang="ts">
import { classes } from '@aerogel/core';
import { computed } from 'vue';
import type { HTMLAttributes } from 'vue';

import PageTitle from './PageTitle.vue';

const { class: rootClasses, fullbleed } = defineProps<{
    class?: HTMLAttributes['class'];
    title?: string;
    fullbleed?: boolean;
}>();

const renderedRootClasses = computed(() =>
    classes('mx-auto flex w-full grow flex-col px-edge py-4 md:py-8', fullbleed || 'max-w-screen-content', rootClasses),
);
</script>
