<template>
    <div
        class="text-primary-text flex min-h-full flex-col overflow-x-clip text-base leading-tight font-normal antialiased"
    >
        <a
            href="#"
            class="bg-surface text-primary-text sr-only z-50 rounded-md shadow-lg focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:px-4 focus:py-3"
            @click.prevent="skipToContent()"
        >
            {{ $td('ui.skipToContent', 'Skip to content') }}
        </a>
        <TooltipProvider :delay-duration="TOOLTIP_DELAY_DURATION">
            <slot v-if="$errors.hasStartupErrors" name="startup-crash">
                <component :is="$ui.requireComponent('startup-crash')" />
            </slot>
            <component :is="$ui.requireComponent('sync-setup')" v-else-if="$ui.hasComponent('sync-setup')">
                <slot />
            </component>
            <slot v-else />
            <slot v-if="!footerHidden" name="footer"><AppFooter /></slot>
            <AppOverlays />
        </TooltipProvider>
    </div>
</template>

<script setup lang="ts">
import { focusElement } from '@aerogel/core/utils/dom';
import { TooltipProvider } from 'reka-ui';

import AppFooter from './AppFooter.vue';
import AppOverlays from './AppOverlays.vue';
import { TOOLTIP_DELAY_DURATION } from './ui/Tooltip';

defineProps<{ footerHidden?: boolean }>();

function skipToContent(): void {
    const main = document.querySelector('main');

    main && focusElement(main);
}
</script>
