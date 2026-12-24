<template>
    <slot v-if="!text && !$slots.content" />
    <component :is="wrapper" v-else v-bind="wrapperProps">
        <component :is="primitives.Root" v-bind="rootProps">
            <component :is="primitives.Trigger" as-child>
                <slot />
            </component>
            <component :is="primitives.Portal">
                <component
                    :is="primitives.Content"
                    :side
                    :align
                    :side-offset
                    :collision-padding
                    :class="renderedContentClasses"
                >
                    <slot name="content">
                        <Markdown v-if="markdown && text" :text :class="renderedMarkdownClasses" />
                        <template v-else>{{ text }}</template>
                    </slot>
                    <component :is="primitives.Arrow" :class="renderedArrowClasses" />
                </component>
            </component>
        </component>
    </component>
</template>

<script setup lang="ts">
import Markdown from '@aerogel/core/components/ui/Markdown.vue';
import Browser from '@aerogel/core/services/Browser';
import { classes } from '@aerogel/core/utils';
import {
    PopoverArrow,
    PopoverContent,
    PopoverPortal,
    PopoverRoot,
    PopoverTrigger,
    TooltipArrow,
    TooltipContent,
    TooltipPortal,
    TooltipProvider,
    TooltipRoot,
    TooltipTrigger,
    injectTooltipProviderContext,
} from 'reka-ui';
import type { TooltipContentProps } from 'reka-ui';
import { computed } from 'vue';
import type { FunctionalComponent, HTMLAttributes } from 'vue';

import { TOOLTIP_DELAY_DURATION } from './Tooltip';

const {
    text,
    markdown,
    side = 'top',
    align,
    sideOffset = 8,
    collisionPadding = 8,
    delayDuration,
    contentClass,
    arrowClass,
} = defineProps<{
    text?: string | null;
    markdown?: boolean;
    side?: TooltipContentProps['side'];
    align?: TooltipContentProps['align'];
    sideOffset?: number;
    collisionPadding?: number;
    delayDuration?: number;
    contentClass?: HTMLAttributes['class'];
    arrowClass?: HTMLAttributes['class'];
}>();

const PassThrough: FunctionalComponent = (_props, { slots }) => slots.default?.();
const needsProvider = injectTooltipProviderContext(null) === null;
const needsFallbackProvider = computed(() => Browser.supportsHover && needsProvider);
const wrapper = computed(() => (needsFallbackProvider.value ? TooltipProvider : PassThrough));
const wrapperProps = computed(() => (needsFallbackProvider.value ? { delayDuration: TOOLTIP_DELAY_DURATION } : {}));
const rootProps = computed(() => (Browser.supportsHover && delayDuration !== undefined ? { delayDuration } : {}));
const primitives = computed(() =>
    Browser.supportsHover
        ? {
              Root: TooltipRoot,
              Trigger: TooltipTrigger,
              Portal: TooltipPortal,
              Content: TooltipContent,
              Arrow: TooltipArrow,
          }
        : {
              Root: PopoverRoot,
              Trigger: PopoverTrigger,
              Portal: PopoverPortal,
              Content: PopoverContent,
              Arrow: PopoverArrow,
          },
);

const renderedContentClasses = computed(() =>
    classes(
        'z-50 max-w-56 rounded-md bg-gray-900 px-2.5 py-1.5 text-xs leading-snug text-white shadow-md focus:outline-hidden dark:bg-gray-800',
        contentClass,
    ),
);

const renderedMarkdownClasses = classes(
    'prose-invert max-h-60 max-w-none overflow-y-auto wrap-break-word text-xs leading-snug text-white [--color-links:currentColor] [&_a]:underline!',
    'prose-headings:my-1 prose-headings:text-xs prose-p:my-1 prose-ul:my-1 prose-ol:my-1 prose-li:my-0 prose-blockquote:my-1 prose-pre:my-1 prose-hr:my-2',
    '[&>:first-child]:mt-0 [&>:last-child]:mb-0',
);

const renderedArrowClasses = computed(() => classes('fill-gray-900 dark:fill-gray-800', arrowClass));
</script>
