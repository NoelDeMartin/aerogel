<template>
    <div>
        <div ref="contentRef" :class="renderedContentClasses" :style="collapsedStyle" @scroll="onContentScroll">
            <div ref="innerRef">
                <slot />
            </div>
        </div>

        <template v-if="showToggle">
            <slot name="toggle" :expanded :toggle>
                <div :class="renderedToggleWrapperClasses">
                    <button type="button" :class="renderedButtonClasses" :aria-expanded="expanded" @click="toggle()">
                        {{ expanded ? resolvedShowLessLabel : resolvedShowMoreLabel }}
                        <IconCheveronRight
                            class="size-3.5 transition-transform"
                            :class="expanded ? '-rotate-90' : 'rotate-90'"
                            aria-hidden="true"
                        />
                    </button>
                </div>
            </slot>
        </template>
    </div>
</template>

<script setup lang="ts">
import { translateWithDefault } from '@aerogel/core/lang';
import { classes } from '@aerogel/core/utils';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { CSSProperties, HTMLAttributes } from 'vue';
import IconCheveronRight from '~icons/zondicons/cheveron-right';

const {
    maxLines = 4,
    maxHeight,
    collapsedClass,
    contentClass,
    buttonClass,
    showMoreLabel,
    showLessLabel,
    togglePosition = 'center',
    fade = true,
} = defineProps<{
    maxLines?: number;
    maxHeight?: number | string;
    collapsedClass?: HTMLAttributes['class'];
    contentClass?: HTMLAttributes['class'];
    buttonClass?: HTMLAttributes['class'];
    showMoreLabel?: string;
    showLessLabel?: string;
    togglePosition?: 'start' | 'center' | 'end';
    fade?: boolean;
}>();

const expanded = defineModel<boolean>('expanded', { default: false });
const isOverflowing = ref(false);
const hasMeasuredCollapsed = ref(false);
const contentRef = ref<HTMLElement | null>(null);
const innerRef = ref<HTMLElement | null>(null);

const resolvedShowMoreLabel = computed(() => showMoreLabel ?? translateWithDefault('ui.showMore', 'Show more'));
const resolvedShowLessLabel = computed(() => showLessLabel ?? translateWithDefault('ui.showLess', 'Show less'));
const showToggle = computed(() => isOverflowing.value || (expanded.value && !hasMeasuredCollapsed.value));

const resolvedMaxHeight = computed<string | undefined>(() => {
    if (typeof maxHeight === 'number') {
        return Number.isFinite(maxHeight) && maxHeight > 0 ? `${maxHeight}px` : undefined;
    }

    if (typeof maxHeight === 'string' && maxHeight.trim() !== '') {
        return maxHeight;
    }

    if (collapsedClass) {
        return undefined;
    }

    return Number.isFinite(maxLines) && maxLines > 0 ? `${maxLines}lh` : undefined;
});

const collapsedStyle = computed<CSSProperties | undefined>(() =>
    !expanded.value && resolvedMaxHeight.value ? { maxHeight: resolvedMaxHeight.value } : undefined,
);

const renderedContentClasses = computed(() =>
    classes(
        'overflow-hidden',
        !expanded.value && !resolvedMaxHeight.value && collapsedClass,
        !expanded.value && fade && isOverflowing.value && 'mask-b-from-55% mask-b-to-100%',
        contentClass,
    ),
);

const renderedToggleWrapperClasses = computed(() =>
    classes(
        'flex',
        togglePosition === 'start' && 'justify-start',
        togglePosition === 'center' && 'justify-center',
        togglePosition === 'end' && 'justify-end',
    ),
);

const renderedButtonClasses = computed(() =>
    classes(
        'clickable hover:bg-hover mt-1 inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-gray-500 transition-colors hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100',
        togglePosition === 'start' && '-ms-2',
        togglePosition === 'end' && '-me-2',
        buttonClass,
    ),
);

let collapsedMaxHeight = 0;
let resizeObserver: ResizeObserver | null = null;

function toggle() {
    expanded.value = !expanded.value;
}

function measureOverflow() {
    const el = contentRef.value;
    const inner = innerRef.value;

    if (!el || !inner) {
        isOverflowing.value = false;

        return;
    }

    if (!expanded.value) {
        collapsedMaxHeight = el.clientHeight;
        hasMeasuredCollapsed.value = collapsedMaxHeight > 0;
        isOverflowing.value = el.scrollHeight > el.clientHeight + 1;

        return;
    }

    if (collapsedMaxHeight > 0) {
        isOverflowing.value = inner.scrollHeight > collapsedMaxHeight + 1;
    }
}

function onContentScroll(event: Event) {
    const el = event.currentTarget as HTMLElement;

    if (expanded.value || el.scrollTop === 0) {
        return;
    }

    const previousScrollTop = el.scrollTop;

    expanded.value = true;
    el.scrollTop = 0;

    nextTick(() => {
        if (!contentRef.value) {
            return;
        }

        const matchViewportY = el.getBoundingClientRect().top + previousScrollTop;

        if (matchViewportY > window.innerHeight - 80) {
            window.scrollBy({ top: matchViewportY - window.innerHeight / 2 });
        }
    });
}

function onSelectionChange() {
    const el = contentRef.value;

    if (!el || expanded.value || !isOverflowing.value) {
        return;
    }

    const selection = window.getSelection();

    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
        return;
    }

    const range = selection.getRangeAt(0);

    if (!el.contains(range.commonAncestorContainer)) {
        return;
    }

    const elRect = el.getBoundingClientRect();
    const rangeRect = range.getBoundingClientRect();

    if (rangeRect.bottom <= elRect.bottom - 20) {
        return;
    }

    expanded.value = true;

    nextTick(() => {
        if (!contentRef.value) {
            return;
        }

        const updatedRect = range.getBoundingClientRect();

        if (updatedRect.bottom > window.innerHeight - 40 || updatedRect.top < 40) {
            window.scrollBy({ top: updatedRect.top - window.innerHeight / 2 });
        }
    });
}

watch([resolvedMaxHeight, () => collapsedClass], () => {
    collapsedMaxHeight = 0;
    hasMeasuredCollapsed.value = false;
    nextTick(measureOverflow);
});

watch(expanded, () => nextTick(measureOverflow));

onMounted(() => {
    if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(measureOverflow);

        if (contentRef.value) {
            resizeObserver.observe(contentRef.value);
        }

        if (innerRef.value) {
            resizeObserver.observe(innerRef.value);
        }
    }

    measureOverflow();
    document.addEventListener('selectionchange', onSelectionChange);
});

onBeforeUnmount(() => {
    resizeObserver?.disconnect();
    document.removeEventListener('selectionchange', onSelectionChange);
});
</script>
