// @vitest-environment happy-dom

import { App } from '@aerogel/core';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { createApp, defineComponent, nextTick } from 'vue';
import { RouterView, createMemoryHistory, createRouter } from 'vue-router';
import type { Router } from 'vue-router';

import { RouterService } from './Router';

describe('Router focus', () => {
    let router: Router;

    beforeEach(async () => {
        router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<main><button>Open</button></main>' } },
                { path: '/heading', component: { template: '<main><h1>Title</h1><button>Filter</button></main>' } },
                { path: '/no-heading', component: { template: '<main>Content</main>' } },
                { path: '/autofocus', component: createAutofocusPage() },
            ],
        });

        App.ready.resolve();
        new RouterService().use(router);
        await router.push('/');
        createApp(RouterView).use(router).mount(document.body);
        focus('button');
    });

    it('focuses page headings', async () => {
        await navigate('/heading');

        expect(document.activeElement).toBe(document.querySelector('h1'));
    });

    it('focuses the main content in pages without headings', async () => {
        await navigate('/no-heading');

        expect(document.activeElement).toBe(document.querySelector('main'));
    });

    it('respects elements focused by the page', async () => {
        await navigate('/autofocus');

        expect(document.activeElement).toBe(document.querySelector('input'));
    });

    it('ignores navigations within the same page', async () => {
        // Arrange
        await navigate('/heading');

        const button = focus('button');

        // Act
        await navigate('/heading?filter=recent');

        // Assert
        expect(document.activeElement).toBe(button);
    });

    async function navigate(path: string): Promise<void> {
        await router.push(path);
        await nextTick();
        await nextTick();
    }

    function focus(selector: string): HTMLElement | null {
        const element = document.querySelector<HTMLElement>(selector);

        element?.focus();

        return element;
    }

    function createAutofocusPage() {
        return defineComponent({
            template: '<main><h1>Title</h1><input ref="input" /></main>',
            mounted() {
                (this.$refs.input as HTMLElement).focus();
            },
        });
    }
});
