import '@aerogel/core/setup-vitest';
import '@aerogel/reactivity/setup-vitest';
import Book from '@aerogel/plugin-routing/testing/stubs/models/Book';
import Chapter from '@aerogel/plugin-routing/testing/stubs/models/Chapter';
import Post from '@aerogel/plugin-routing/testing/stubs/models/Post';
import { bootModels } from 'soukai-bis';
import { beforeEach } from 'vite-plus/test';

beforeEach(() => {
    bootModels({ Book, Chapter, Post }, { reset: true });
});
