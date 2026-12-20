<template>
    <TruncatedContent
        v-if="truncate && !inline"
        :max-lines="truncatedMaxLines"
        :show-more-label="truncatedShowMoreLabel"
        :show-less-label="truncatedShowLessLabel"
        :toggle-position="truncatedTogglePosition"
    >
        <root />
    </TruncatedContent>
    <root v-else />
</template>

<script setup lang="ts">
import TruncatedContent from '@aerogel/core/components/ui/TruncatedContent.vue';
import { translate, translateWithDefault } from '@aerogel/core/lang';
import AutoLinking from '@aerogel/core/services/AutoLinking';
import {
    getMarkdownRouter,
    hasMarkdownSlots,
    parseMarkdownHtml,
    renderMarkdown,
    renderMarkdownSlots,
} from '@aerogel/core/utils/markdown';
import type { MarkdownSlotRenderer } from '@aerogel/core/utils/markdown';
import { renderVNode } from '@aerogel/core/utils/vue';
import { isInstanceOf } from '@noeldemartin/utils';
import { computed, h, mergeProps, useAttrs } from 'vue';
import type { VNode } from 'vue';

defineOptions({ inheritAttrs: false });

const {
    as,
    inline,
    langKey,
    langParams,
    langDefault,
    text,
    actions,
    autoLink = true,
    truncate,
    truncatedMaxLines,
    truncatedShowMoreLabel,
    truncatedShowLessLabel,
    truncatedTogglePosition,
} = defineProps<{
    as?: string;
    inline?: boolean;
    langKey?: string;
    langParams?: number | Record<string, unknown>;
    langDefault?: string;
    text?: string;
    actions?: Record<string, () => unknown>;
    autoLink?: string | string[] | boolean;
    truncate?: boolean;
    truncatedMaxLines?: number;
    truncatedShowMoreLabel?: string;
    truncatedShowLessLabel?: string;
    truncatedTogglePosition?: 'start' | 'center' | 'end';
}>();

const attrs = useAttrs();
const slots = defineSlots<{
    default?(): VNode[];
    [name: string]: MarkdownSlotRenderer | undefined;
}>();
const markdown = computed(() => {
    if (slots.default) {
        return slots.default().map(renderVNode).join('');
    }

    return (
        text ??
        (langKey &&
            (langDefault
                ? translateWithDefault(langKey, langDefault, langParams ?? {})
                : translate(langKey, langParams ?? {})))
    );
});
const html = computed(() => {
    if (!markdown.value) {
        return null;
    }

    let renderedHtml = renderMarkdown(markdown.value);

    if (inline) {
        renderedHtml = renderedHtml.replace('<p>', '<span>').replace('</p>', '</span>');
    }

    return renderedHtml;
});
const fragment = computed(() => (html.value && hasMarkdownSlots(html.value) ? parseMarkdownHtml(html.value) : null));

const root = () => {
    const tag = as ?? (inline ? 'span' : 'div');
    const props = mergeProps(
        {
            ...attrs,
            class: `${attrs.class ?? ''} ${inline ? '' : 'prose dark:prose-invert'}`,
        },
        { onClick },
    );

    if (!html.value) {
        return h(tag, props);
    }

    if (fragment.value && hasNamedSlots()) {
        return h(tag, props, renderMarkdownSlots(fragment.value, slots));
    }

    return h(tag, { ...props, innerHTML: html.value });
};

function hasNamedSlots(): boolean {
    return Object.keys(slots).some((name) => name !== 'default' && Boolean(slots[name]));
}

function isPlainLeftClick(event: MouseEvent): boolean {
    return event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

function getClickedAnchor({ currentTarget, target }: MouseEvent): HTMLAnchorElement | null {
    const anchor = isInstanceOf(target, Element) ? target.closest('a[href]') : null;

    if (
        !isInstanceOf(anchor, HTMLAnchorElement) ||
        !isInstanceOf(currentTarget, Element) ||
        !currentTarget.contains(anchor)
    ) {
        return null;
    }

    return anchor;
}

async function onClick(event: MouseEvent) {
    const { target } = event;

    if (isInstanceOf(target, HTMLElement) && target.dataset.markdownAction) {
        actions?.[target.dataset.markdownAction]?.();

        return;
    }

    if (event.defaultPrevented || !event.cancelable || !isPlainLeftClick(event)) {
        return;
    }

    const anchor = getClickedAnchor(event);

    if (!anchor || anchor.hasAttribute('download')) {
        return;
    }

    const { markdownRoute } = anchor.dataset;

    if (markdownRoute) {
        const router = getMarkdownRouter();

        if (router) {
            event.preventDefault();

            router.visit(markdownRoute);
        }

        return;
    }

    if (autoLink === false || anchor.getAttribute('href')?.startsWith('#')) {
        return;
    }

    const resolverNames = autoLink === true ? undefined : autoLink;
    const handler = AutoLinking.captureLink(anchor.href, resolverNames);

    if (!handler) {
        return;
    }

    event.preventDefault();

    await handler({ anchor });
}
</script>

<style scoped>
/* @apply .text-links .font-normal .no-underline .hover:underline; */
* :deep(a) {
    --tw-font-weight: var(--font-weight-normal);
    text-decoration-line: none;
    color: var(--color-links);
    font-weight: var(--font-weight-normal);
}

@media (hover: hover) {
    * :deep(a:hover) {
        text-decoration-line: underline;
    }
}
</style>
