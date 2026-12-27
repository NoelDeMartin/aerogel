<template>
    <!-- @vue-generic {T} -->
    <HeadlessModal v-slot="{ close }" v-bind="props" :ref="forwardRef" :persistent>
        <HeadlessModalOverlay
            v-if="!metadata.inline"
            class="fixed inset-0 z-40 transition-opacity duration-300 will-change-[opacity]"
            :class="{
                'animate-[fade-in_var(--tw-duration)_ease-in-out]': !hasRenderedModals,
                'bg-black/30 dark:bg-black/60':
                    firstVisibleModal?.id === id || (!firstVisibleModal && modals[0]?.id === id),
                'pointer-events-none! opacity-0': !firstVisibleModal,
                hidden: renderFullscreen,
            }"
        />
        <HeadlessModalContent v-bind="contentProps" :class="renderedWrapperClass" @animationend="onAnimationEnd">
            <div
                v-if="!persistent && !closeHidden"
                class="absolute top-0 right-0 pt-3.5 pr-2.5"
                :class="{ 'hidden sm:block': !renderFullscreen }"
            >
                <button
                    type="button"
                    class="clickable z-10 rounded-full p-2.5 text-gray-400 hover:text-gray-500 dark:hover:text-gray-200"
                    @click="close()"
                >
                    <span class="sr-only">{{ $td('ui.close', 'Close') }}</span>
                    <IconClose class="size-4" />
                </button>
            </div>

            <HeadlessModalTitle
                v-if="title"
                class="text-primary-text px-4 pt-5 text-base font-semibold"
                :class="{
                    'sr-only': titleHidden,
                    'pb-0': description && !descriptionHidden,
                    'pb-2': !description || descriptionHidden,
                }"
            >
                <Markdown :text="title" inline />
            </HeadlessModalTitle>

            <HeadlessModalDescription
                v-if="description"
                class="px-4 pt-1 pb-2"
                :class="{ 'sr-only': descriptionHidden }"
            >
                <Markdown :text="description" class="text-sm leading-6 text-gray-500 dark:text-gray-400" />
            </HeadlessModalDescription>

            <div :class="renderedContentClass">
                <slot :close />
            </div>

            <div v-if="$slots.footer" class="shrink-0 px-4 pb-4">
                <slot name="footer" :close />
            </div>
        </HeadlessModalContent>
    </HeadlessModal>
</template>

<script lang="ts">
import type { ModalExpose, ModalProps, ModalSlots } from '@aerogel/core/components/contracts/Modal';
import HeadlessModal from '@aerogel/core/components/headless/HeadlessModal.vue';
import HeadlessModalContent from '@aerogel/core/components/headless/HeadlessModalContent.vue';
import HeadlessModalDescription from '@aerogel/core/components/headless/HeadlessModalDescription.vue';
import HeadlessModalOverlay from '@aerogel/core/components/headless/HeadlessModalOverlay.vue';
import HeadlessModalTitle from '@aerogel/core/components/headless/HeadlessModalTitle.vue';
import Markdown from '@aerogel/core/components/ui/Markdown.vue';
import { useForwardExpose } from '@aerogel/core/composables/useForwardExpose';
import { injectModal, modals, useModal } from '@aerogel/core/ui/modals';
import type { ModalController } from '@aerogel/core/ui/modals';
import UI from '@aerogel/core/ui/UI';
import { classes } from '@aerogel/core/utils/classes';
import type { AcceptRefs } from '@aerogel/core/utils/vue';
import { reactiveMap } from '@noeldemartin/utils/vue';
import { computed } from 'vue';
import type { ComponentPublicInstance, HTMLAttributes } from 'vue';
import IconClose from '~icons/zondicons/close';

const renderedModals = reactiveMap<ModalController>();
</script>

<script setup lang="ts" generic="T = void">
type HeadlessModalInstance = ComponentPublicInstance & ModalExpose;

const {
    class: contentClass = '',
    wrapperClass = '',
    title,
    titleHidden,
    description,
    persistent,
    closeHidden,
    fullscreen,
    fullscreenOnMobile,
    ...props
} = defineProps<
    ModalProps & {
        wrapperClass?: HTMLAttributes['class'];
        class?: HTMLAttributes['class'];
        closeHidden?: boolean;
    }
>();

defineSlots<
    ModalSlots<T> & {
        footer?(props: { close(result?: T): Promise<void> }): unknown;
    }
>();
defineExpose<AcceptRefs<ModalExpose>>({
    $content: computed(() => $modal.value?.$content),
});

const { forwardRef, currentRef: $modal } = useForwardExpose<HeadlessModalInstance>();
const { id, visible, metadata } = useModal();
const modal = injectModal();
const inForeground = computed(
    () =>
        visible.value &&
        modals.value
            .slice(0)
            .reverse()
            .find((modal) => modal.visible.value)?.id === id.value,
);
const firstVisibleModal = computed(() => modals.value.find((modal) => modal.visible.value));
const hasRenderedModals = computed(() => modals.value.some((modal) => renderedModals.has(modal)));
const contentProps = computed(() => (description ? {} : { 'aria-describedby': undefined }));
const renderedContentClass = computed(() =>
    classes(
        'overflow-auto px-4 pb-4 flex flex-col flex-1 min-h-0 isolate',
        { 'pt-4': !title || titleHidden },
        contentClass,
    ),
);
const renderFullscreen = computed(() => fullscreen || (fullscreenOnMobile && UI.mobile));
const renderedWrapperClass = computed(() =>
    classes(
        'isolate flex flex-col overflow-hidden bg-surface text-left',
        metadata.value.inline
            ? renderFullscreen.value
                ? 'absolute inset-0'
                : 'relative w-lg max-w-full max-h-[90vh] rounded-lg shadow-xl'
            : [
                  'fixed z-40 duration-300',
                  renderFullscreen.value
                      ? [
                            'inset-0 transition-[transform,translate] will-change-[transform,translate]',
                            renderedModals.has(modal.value) || 'animate-[slide-in_var(--tw-duration)_ease-in-out]',
                            inForeground.value ? 'translate-y-0' : 'pointer-events-none translate-y-full',
                        ]
                      : [
                            'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full',
                            'max-w-[calc(100%-2rem)] max-h-[90vh] rounded-lg shadow-xl sm:max-w-lg',
                            'transition-[scale,opacity] will-change-[scale,opacity]',
                            renderedModals.has(modal.value) ||
                                'animate-[fade-in_var(--tw-duration)_ease-in-out,grow_var(--tw-duration)_ease-in-out]',
                            inForeground.value ? 'scale-100 opacity-100' : 'pointer-events-none scale-50 opacity-0',
                        ],
              ],
        wrapperClass,
    ),
);

function onAnimationEnd(event: AnimationEvent): void {
    if (event.target !== event.currentTarget) {
        return;
    }

    renderedModals.add(modal.value);
}
</script>
