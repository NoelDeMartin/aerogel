import { defineSettings } from '@aerogel/core/utils/settings';

import Theme from './Theme.vue';

export default defineSettings([
    {
        priority: 90,
        component: Theme,
    },
]);
