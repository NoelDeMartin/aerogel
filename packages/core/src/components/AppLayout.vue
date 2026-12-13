<template>
    <div
        class="text-primary-text flex min-h-full flex-col overflow-x-clip text-base leading-tight font-normal antialiased"
    >
        <TooltipProvider :delay-duration="TOOLTIP_DELAY_DURATION">
            <slot v-if="$errors.hasStartupErrors" name="startup-crash">
                <component :is="$ui.requireComponent('startup-crash')" />
            </slot>
            <component :is="$ui.requireComponent('cloud-setup')" v-else-if="$ui.hasComponent('cloud-setup')">
                <slot />
            </component>
            <slot v-else />
            <slot v-if="!footerHidden" name="footer"><AppFooter /></slot>
            <AppOverlays />
        </TooltipProvider>
    </div>
</template>

<script setup lang="ts">
import { TooltipProvider } from 'reka-ui';

import AppFooter from './AppFooter.vue';
import AppOverlays from './AppOverlays.vue';
import { TOOLTIP_DELAY_DURATION } from './ui/Tooltip';

defineProps<{ footerHidden?: boolean }>();
</script>
