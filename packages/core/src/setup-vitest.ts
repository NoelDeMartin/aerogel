import Events from '@aerogel/core/services/Events';
import { resetServiceStores } from '@aerogel/core/services/store';
import { FakeLocalStorage } from '@noeldemartin/testing';
import { beforeEach, vi } from 'vite-plus/test';

FakeLocalStorage.patchGlobal();

beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();

    Events.reset();
    FakeLocalStorage.reset();
    FakeLocalStorage.patchGlobal();

    resetServiceStores();
});
