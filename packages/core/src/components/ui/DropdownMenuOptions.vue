<template>
    <DropdownMenuContent
        class="bg-surface gap-y-0.5 rounded-lg p-1.5 shadow-lg ring-1 ring-black/5 dark:ring-white/10"
        :align="dropdownMenu.align"
        :side="dropdownMenu.side"
    >
        <slot>
            <DropdownMenuOption
                v-for="(option, key) in dropdownMenu.options"
                :key
                :as="option.route || option.href ? HeadlessButton : undefined"
                :class="option.class"
                :disabled="option.disabled"
                v-bind="
                    option.route || option.href
                        ? {
                              href: option.href,
                              route: option.route,
                              routeParams: option.routeParams,
                              routeQuery: option.routeQuery,
                          }
                        : {}
                "
                @select="option.click?.()"
            >
                <component :is="option.icon" v-if="option.icon" class="size-4 shrink-0" />
                <span class="pointer-events-none">{{ option.label }}</span>
            </DropdownMenuOption>
        </slot>
    </DropdownMenuContent>
</template>

<script setup lang="ts">
import type { DropdownMenuExpose } from '@aerogel/core/components/contracts/DropdownMenu';
import { injectReactiveOrFail } from '@aerogel/core/utils';
import { DropdownMenuContent } from 'reka-ui';

import HeadlessButton from '../headless/HeadlessButton.vue';
import DropdownMenuOption from './DropdownMenuOption.vue';

const dropdownMenu = injectReactiveOrFail<DropdownMenuExpose>(
    'dropdown-menu',
    '<DropdownMenuOptions> must be a child of a <DropdownMenu>',
);
</script>
