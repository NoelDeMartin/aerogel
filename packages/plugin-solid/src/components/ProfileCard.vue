<template>
    <div class="bg-surface-muted relative flex items-center rounded-md p-4" :class="{ 'pr-12': hasAction }">
        <SolidAvatar :user="profile ?? undefined" class="mr-3 size-14 shrink-0 sm:size-16" />
        <div class="-m-1 flex min-w-0 flex-1 flex-col overflow-hidden p-1">
            <Link
                v-if="profile && linkWebId && !showWebId"
                :href="profile.webId"
                class="text-primary-text min-h-0 truncate font-semibold"
                :title="displayName"
            >
                {{ displayName }}
            </Link>
            <span v-else class="text-primary-text truncate font-semibold" :title="displayName">
                {{ displayName }}
            </span>
            <template v-if="profile && showWebId">
                <Link
                    v-if="linkWebId"
                    :href="profile.webId"
                    class="text-secondary-text mt-0.5 min-h-0 truncate text-sm font-light"
                    :title="profile.webId"
                >
                    {{ profile.webId }}
                </Link>
                <span
                    v-else
                    class="text-secondary-text mt-0.5 min-h-0 truncate text-sm font-light"
                    :title="profile.webId"
                >
                    {{ profile.webId }}
                </span>
            </template>
        </div>
        <div v-if="hasAction" class="absolute top-1 right-1">
            <slot name="action" />
        </div>
    </div>
</template>

<script setup lang="ts">
import { Link, translateWithDefault } from '@aerogel/core';
import Solid from '@aerogel/plugin-solid/services/Solid';
import { userDisplayName } from '@aerogel/plugin-solid/utils/users';
import type { SolidUserProfile } from '@noeldemartin/solid-utils';
import { computed, useSlots } from 'vue';

import SolidAvatar from './SolidAvatar.vue';

const { user, linkWebId = false } = defineProps<{
    user?: SolidUserProfile;
    linkWebId?: boolean;
}>();

const slots = useSlots();
const profile = computed(() => user ?? Solid.user);
const displayName = computed(() =>
    profile.value ? userDisplayName(profile.value) : translateWithDefault('user.anonymous', 'Anonymous'),
);
const showWebId = computed(() => !!profile.value && displayName.value !== profile.value.webId);
const hasAction = computed(() => !!slots.action);
</script>
