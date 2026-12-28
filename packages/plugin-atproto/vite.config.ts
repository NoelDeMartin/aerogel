import { URL, fileURLToPath } from 'node:url';

import { defineConfig } from 'vite-plus';

export default defineConfig({
    resolve: {
        alias: {
            '@aerogel/plugin-atproto': fileURLToPath(new URL('./src/', import.meta.url)),
        },
    },
});
