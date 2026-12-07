<template>
    <div
        class="text-primary-text flex min-h-full flex-col overflow-x-clip text-base leading-tight font-normal antialiased"
    >
        <slot v-if="$errors.hasStartupErrors" name="startup-crash">
            <component :is="$ui.requireComponent('startup-crash')" />
        </slot>
        <component :is="$ui.requireComponent('cloud-setup')" v-else-if="$ui.hasComponent('cloud-setup')">
            <slot />
        </component>
        <slot v-else />

        <AppOverlays />
    </div>
</template>

<script setup lang="ts">
import AppOverlays from './AppOverlays.vue';
</script>
