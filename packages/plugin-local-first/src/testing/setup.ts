import '@aerogel/core/setup-vitest';
import '@aerogel/reactivity/setup-vitest';
import Post from '@aerogel/plugin-local-first/testing/stubs/models/Post';
import PostsCollection from '@aerogel/plugin-local-first/testing/stubs/models/PostsCollection';
import { FakeServer } from '@noeldemartin/testing';
import { SolidEngine, bootModels, setRemoteEngine } from 'soukai-bis';
import { beforeEach, vi } from 'vite-plus/test';

beforeEach(() => {
    Post.sync = true;
    PostsCollection.sync = false;

    vi.useFakeTimers({ toFake: ['Date'] });

    bootModels({ Post, PostsCollection }, { reset: true });
    setRemoteEngine(new SolidEngine({ fetch: FakeServer.fetch }));
});
