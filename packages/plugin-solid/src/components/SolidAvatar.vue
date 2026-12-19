<template>
    <div class="@container relative flex items-center justify-center rounded-full bg-gray-200 dark:bg-white/10">
        <SolidImage :src="profile?.avatarUrl" alt="" class="absolute inset-0 size-full rounded-full">
            <template #fallback>
                <span
                    v-if="userInitials"
                    class="text-[length:36cqw] font-semibold tracking-wider text-gray-500 dark:text-gray-400"
                    aria-hidden="true"
                >
                    <span class="inline-block">{{ userInitials }}</span>
                </span>
                <IconAnonymous v-else class="size-3/5 text-gray-500 dark:text-gray-400" />
            </template>
        </SolidImage>
    </div>
</template>

<script setup lang="ts">
import Solid from '@aerogel/plugin-solid/services/Solid';
import type { SolidUserProfile } from '@noeldemartin/solid-utils';
import { computed } from 'vue';
import IconAnonymous from '~icons/ooui/user-anonymous';

import SolidImage from './SolidImage.vue';

const { user } = defineProps<{ user?: SolidUserProfile }>();
const profile = computed(() => user ?? Solid.user);

const userInitials = computed(() => {
    const name = profile.value?.name ?? '';

    return name
        .trim()
        .split(' ')
        .map((part) => part[0]?.toUpperCase())
        .join('')
        .slice(0, 3);
});
</script>
