import { defineServiceState } from '@aerogel/core/services/utils';
import type { Component } from 'vue';

import { ColorSchemes, Layouts, getCurrentLayout, getSystemColorScheme } from './utils';
import type { ColorScheme } from './utils';

export interface UIToast {
    id: string;
    component: Component;
    properties: Record<string, unknown>;
}

export default defineServiceState({
    name: 'ui',
    persist: ['colorScheme'],
    initialState: () => ({
        toasts: [] as UIToast[],
        layout: getCurrentLayout(),
        colorScheme: ColorSchemes.System as ColorScheme,
        systemColorScheme: getSystemColorScheme(),
    }),
    computed: {
        desktop: ({ layout }) => layout === Layouts.Desktop,
        mobile: ({ layout }) => layout === Layouts.Mobile,
        dark: ({ colorScheme, systemColorScheme }) =>
            (colorScheme === ColorSchemes.System ? systemColorScheme : colorScheme) === ColorSchemes.Dark,
    },
});
