import 'soukai-bis/setup-vitest';
import '@aerogel/core/setup-vitest';
import { bootModels, setupAsyncContext } from '@aerogel/plugin-solid/utils/soukai';
import type { ModelsGlob } from '@aerogel/plugin-solid/utils/soukai';
import { beforeAll, beforeEach } from 'vite-plus/test';

let appModels: ModelsGlob;

beforeAll(async () => {
    const module = await import('virtual:aerogel-models');

    appModels = module.default;
});

beforeEach(() => {
    setupAsyncContext();
    bootModels(appModels);
});
