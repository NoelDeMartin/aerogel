import 'fake-indexeddb/auto';
import '@noeldemartin/testing/setup-vitest';
import Cache from '@aerogel/core/services/Cache';
import Events from '@aerogel/core/services/Events';
import NetworkCache from '@aerogel/core/services/NetworkCache';
import { destroyServices } from '@aerogel/core/services/registry';
import { resetServiceStores } from '@aerogel/core/services/store';
import { FakeCacheStorage, FakeLocalStorage } from '@noeldemartin/testing';
import { beforeEach } from 'vite-plus/test';

FakeLocalStorage.patchGlobal();
FakeCacheStorage.patchGlobal();

beforeEach(async () => {
    FakeLocalStorage.patchGlobal();
    FakeCacheStorage.patchGlobal();

    Events.reset();

    if (typeof document !== 'undefined') {
        document.body.innerHTML = '';
    }

    await destroyServices();
    await Cache.clear();
    await NetworkCache.clear();

    resetServiceStores();
});
