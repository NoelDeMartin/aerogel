<template>
    <SolidAccountIdentity>
        <template #trailing>
            <span v-if="!$solid.isLoggedIn()" class="text-muted-text shrink-0">
                {{ $td('solid.account.disconnected', '(disconnected)') }}
            </span>
        </template>
    </SolidAccountIdentity>
</template>

<script setup lang="ts">
import SolidAccountIdentity from './SolidAccountIdentity.vue';
</script>
