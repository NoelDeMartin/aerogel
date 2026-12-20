import '@aerogel/core/setup-vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import { afterEach, vi } from 'vite-plus/test';

vi.mock('dompurify', async () => {
    return { default: { sanitize: (html: string) => html } };
});

enableAutoUnmount(afterEach);
