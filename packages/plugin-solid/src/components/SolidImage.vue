<template>
    <img v-if="sourceUrl && !loadFailed" v-bind="$attrs" :src="sourceUrl" :alt :class="className" @error="onError" />
    <slot v-else name="fallback" :failed="loadFailed" :loading="loading">
        <div
            :class="
                classes(
                    'flex items-center justify-center bg-gray-200 text-gray-500 dark:bg-white/10 dark:text-gray-400',
                    className,
                )
            "
            aria-hidden="true"
        >
            <IconImageBroken v-if="loadFailed" class="size-1/2 max-h-12 max-w-12" />
            <IconImage v-else class="size-1/2 max-h-12 max-w-12" />
        </div>
    </slot>
</template>

<script setup lang="ts">
import { classes } from '@aerogel/core';
import { useSolidFile } from '@aerogel/plugin-solid/composables/useSolidFile';
import type { Nullable } from '@noeldemartin/utils';
import { isLocalUrl } from 'soukai-bis';
import { computed, ref, watch } from 'vue';
import type { HTMLAttributes } from 'vue';
import IconImage from '~icons/mdi/image';
import IconImageBroken from '~icons/mdi/image-remove';

defineOptions({ inheritAttrs: false });

const {
    src,
    alt,
    class: className,
} = defineProps<{
    src?: Nullable<string>;
    alt?: string;
    class?: HTMLAttributes['class'];
}>();
const emit = defineEmits<{ error: [event: Event] }>();
const { url, loading } = useSolidFile(() => src);
const loadFailed = ref(false);
const sourceUrl = computed(() => {
    if (!src) {
        return undefined;
    }

    if (url.value) {
        return url.value;
    }

    return loading.value || isLocalUrl(src) ? undefined : src;
});

function onError(event: Event): void {
    loadFailed.value = true;

    emit('error', event);
}

watch(
    () => [src, sourceUrl.value],
    () => {
        loadFailed.value = false;
    },
);
</script>
