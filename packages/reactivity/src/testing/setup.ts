import '@aerogel/reactivity/setup-vitest';
import { getReactivityConfig, setReactivityConfig } from '@aerogel/reactivity/lib/config';
import Book from '@aerogel/reactivity/testing/stubs/models/Book';
import Chapter from '@aerogel/reactivity/testing/stubs/models/Chapter';
import Item from '@aerogel/reactivity/testing/stubs/models/Item';
import Post from '@aerogel/reactivity/testing/stubs/models/Post';
import Shelf from '@aerogel/reactivity/testing/stubs/models/Shelf';
import Task from '@aerogel/reactivity/testing/stubs/models/Task';
import User from '@aerogel/reactivity/testing/stubs/models/User';
import TestingComputedModelsCache from '@aerogel/reactivity/testing/TestingComputedModelsCache';
import { bootModels } from 'soukai-bis';
import { beforeEach, vi } from 'vite-plus/test';

setReactivityConfig({ computedModelsCache: TestingComputedModelsCache });

const defaultConfig = getReactivityConfig();

beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });

    setReactivityConfig(defaultConfig);
    bootModels({ Book, Chapter, Item, Post, Shelf, Task, User }, { reset: true });

    await TestingComputedModelsCache.clear();
});
