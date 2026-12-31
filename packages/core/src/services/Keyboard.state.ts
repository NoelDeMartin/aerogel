import { defineServiceState } from '@aerogel/core/services/utils';

export default defineServiceState({
    name: 'keyboard',
    persist: ['singleKeyShortcuts'],
    initialState: () => ({
        singleKeyShortcuts: true,
    }),
});
