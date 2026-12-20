import '@aerogel/core/setup-vitest';
import '@aerogel/reactivity/setup-vitest';
import Gallery from '@aerogel/plugin-solid/testing/stubs/models/Gallery';
import User from '@aerogel/plugin-solid/testing/stubs/models/User';
import { bootModels } from 'soukai-bis';
import { beforeEach, vi } from 'vite-plus/test';

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });

    bootModels({ Gallery, User }, { reset: true });
});
