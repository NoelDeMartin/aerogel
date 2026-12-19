import Events from '@aerogel/core/services/Events';
import { destroyServices } from '@aerogel/core/services/registry';
import FakeCacheStorage from '@aerogel/core/testing/stubs/FakeCacheStorage';
import { FakeLocalStorage } from '@noeldemartin/testing';
import { enableAutoUnmount } from '@vue/test-utils';
import { afterEach, beforeEach, vi } from 'vite-plus/test';

vi.mock('dompurify', async () => {
    return { default: { sanitize: (html: string) => html } };
});

beforeEach(async () => {
    Events.reset();
    FakeLocalStorage.reset();
    FakeLocalStorage.patchGlobal();

    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.stubGlobal('caches', new FakeCacheStorage());

    document.body.innerHTML = '';

    await destroyServices();
});

enableAutoUnmount(afterEach);
