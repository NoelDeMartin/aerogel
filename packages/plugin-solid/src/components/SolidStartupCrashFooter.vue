<template>
    <SolidAccountIdentity>
        <template #trailing>
            <span v-if="!$solid.isLoggedIn()" class="shrink-0 text-gray-600 dark:text-gray-400">
                {{ $td('solid.account.disconnected', '(disconnected)') }}
            </span>
        </template>
    </SolidAccountIdentity>
</template>

<script setup lang="ts">
import SolidAccountIdentity from './SolidAccountIdentity.vue';
</script>
