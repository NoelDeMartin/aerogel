import { defineSettings } from '@aerogel/core/utils/settings';

import ClearCache from './ClearCache.vue';
import KeyboardShortcuts from './KeyboardShortcuts.vue';

export default defineSettings([
    {
        priority: 40,
        component: KeyboardShortcuts,
    },
    {
        priority: 1,
        component: ClearCache,
        development: true,
    },
]);
