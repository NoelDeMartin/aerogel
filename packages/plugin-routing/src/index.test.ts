import { AutoLinking, UI, defineModule } from '@aerogel/core';
import type { UIComponent } from '@aerogel/core';
import Router from '@aerogel/plugin-routing/services/Router';
import Post from '@aerogel/plugin-routing/testing/stubs/models/Post';
import { mock } from '@noeldemartin/testing';
import { noop } from '@noeldemartin/utils';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createApp } from 'vue';

import routing, { defineRoutes } from './index';

vi.mock('vue-router', async () => {
    // oxlint-disable-next-line typescript/consistent-type-imports
    const original = await vi.importActual<typeof import('vue-router')>('vue-router');

    return {
        ...original,
        createWebHistory: original.createMemoryHistory,
    };
});

describe('Routing plugin', () => {
    it('Initializes router', async () => {
        // Arrange
        const routes = [{ name: 'home', path: '/home', component: noop }];

        // Act
        await routing({ routes }).install(createApp({}), {});

        // Assert
        expect(Router.hasRoute('home')).toBe(true);
    });

    it('Captures same-origin routes and skips other URLs', async () => {
        // Arrange
        const routes = [{ name: 'home', path: '/home', component: noop }];
        await routing({ routes }).install(createApp({}), {});
        vi.stubGlobal('document', { location: new URL('https://app.example/') });

        // Act & Assert
        expect(AutoLinking.captureLink('https://app.example/home?tab=lists#recent', 'default')).toBeTypeOf('function');
        expect(AutoLinking.captureLink('https://app.example.other/home', 'default')).toBeNull();
        expect(AutoLinking.captureLink('https://app.example/manual.pdf', 'default')).toBeNull();
    });

    it.each([undefined, 'not-found', '404'])('Skips URLs matching the not found route: %s', async (name) => {
        // Arrange
        const routes = defineRoutes([
            { name: 'home', path: '/home', component: { render: () => null } },
            ...(name ? [{ name, path: '/:path(.*)*', component: { render: () => null } }] : []),
        ]);
        await routing({ routes }).install(createApp({}), {});
        vi.stubGlobal('document', { location: new URL('https://app.example/') });

        // Act & Assert
        expect(AutoLinking.captureLink('https://app.example/home', 'default')).toBeTypeOf('function');
        expect(AutoLinking.captureLink('https://app.example/manual.pdf', 'default')).toBeNull();
    });

    it('Preserves the destination when navigating under a base path', async () => {
        // Arrange
        const routes = [{ name: 'home', path: '/home', component: { render: () => null } }];
        await routing({ routes, basePath: '/app/' }).install(createApp({}), {});
        vi.stubGlobal('document', { location: new URL('https://app.example/app/') });
        const destination = '/app/home?tag=a&tag=b&flag#recent%20lists';

        // Act
        const handler = AutoLinking.captureLink(`https://app.example${destination}`, 'default');
        await handler?.({ anchor: mock<HTMLAnchorElement>() });

        // Assert
        expect(Router.requireInstance().currentRoute.value).toMatchObject({
            name: 'home',
            href: destination,
            query: { tag: ['a', 'b'], flag: null },
            hash: '#recent lists',
        });
        expect(AutoLinking.captureLink('https://app.example/home', 'default')).toBeNull();
        expect(AutoLinking.captureLink('https://app.example/application/home', 'default')).toBeNull();
    });

    it('Registers module routes and bindings', async () => {
        // Arrange
        const use = vi.spyOn(Router.requireInstance(), 'use');
        const routes = [{ name: 'home', path: '/home', component: noop }];
        const posts = defineModule({
            routes: [{ name: 'posts.show', path: '/posts/:post', component: noop }],
            bindings: { post: Post },
        });

        // Act
        await routing({ routes }).install(createApp({}), { modules: [posts] });

        // Assert
        expect(Router.hasRoute('home')).toBe(true);
        expect(Router.hasRoute('posts.show')).toBe(true);
        expect(use).toHaveBeenCalledWith(expect.anything(), { bindings: { post: Post } });
    });

    it('Initializes router without root routes', async () => {
        // Arrange
        const posts = defineModule({
            routes: [{ name: 'posts.index', path: '/posts', component: noop }],
        });

        // Act
        await routing().install(createApp({}), { modules: [posts] });

        // Assert
        expect(Router.hasRoute('posts.index')).toBe(true);
    });

    it('Preserves custom router-link component', async () => {
        // Arrange
        const customRouterLink = mock<UIComponent>();

        UI.registerComponent('router-link', customRouterLink);

        // Act
        await routing().install(createApp({}), {});

        // Assert
        expect(UI.resolveComponent('router-link')).toBe(customRouterLink);
    });
});
