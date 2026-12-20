import { Events, destroyServices } from '@aerogel/core';
import Book from '@aerogel/plugin-routing/testing/stubs/models/Book';
import Chapter from '@aerogel/plugin-routing/testing/stubs/models/Chapter';
import Post from '@aerogel/plugin-routing/testing/stubs/models/Post';
import { resetReactiveState } from '@aerogel/reactivity';
import { FakeLocalStorage } from '@noeldemartin/testing';
import {
    InMemoryEngine,
    bootCoreModels,
    bootModels,
    resetModelListeners,
    setEngine,
    setRemoteEngine,
} from 'soukai-bis';
import { beforeEach, vi } from 'vite-plus/test';

beforeEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Events.reset();
    FakeLocalStorage.reset();
    FakeLocalStorage.patchGlobal();
    resetModelListeners();
    resetReactiveState();
    bootCoreModels({ reset: true });
    bootModels({ Book, Chapter, Post }, { reset: true });
    setEngine(new InMemoryEngine());
    setRemoteEngine(null);

    await destroyServices();
});
