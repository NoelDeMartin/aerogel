<template>
    <div v-if="$solid.user" class="flex min-w-0 items-center gap-2 text-start text-sm">
        <span class="shrink-0 text-gray-600 dark:text-gray-400">
            {{ $td('solid.account.signedInAsLabel', 'Signed in as') }}
        </span>
        <Link :href="$solid.user.webId" rel="noopener" class="flex min-w-0 items-center gap-1">
            <SolidAvatar class="size-6 shrink-0" aria-hidden="true" />
            <span class="truncate" :title="accountName">
                {{ accountName }}
            </span>
        </Link>
        <slot name="trailing" />
    </div>
</template>

<script setup lang="ts">
import { Link } from '@aerogel/core';
import Solid from '@aerogel/plugin-solid/services/Solid';
import { computed } from 'vue';

import SolidAvatar from './SolidAvatar.vue';

defineSlots<{ trailing?(): unknown }>();

const accountName = computed(() => Solid.user?.name || Solid.user?.webId);
</script>
