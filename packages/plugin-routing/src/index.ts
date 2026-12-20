import { AutoLinking, UI, bootServices, setMarkdownRouter } from '@aerogel/core';
import type { Plugin } from '@aerogel/core';
import { urlParse, urlRoot } from '@noeldemartin/utils';
import Aerogel from 'virtual:aerogel';
import { RouterLink, createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';

import Router from './services/Router';
import type { RouteBindings } from './services/Router';
import { isNotFoundRoute } from './utils/internal';

const services = { $router: Router };

export * from './services/Router';
export * from './utils';
export * from './components';
export * from './pages';
export { default as Router } from './services/Router';

export interface Options {
    routes?: RouteRecordRaw[];
    bindings?: RouteBindings;
    basePath?: string;
}

export type RoutingServices = typeof services;

export default function routing(options: Options = {}): Plugin {
    return {
        async install(app, appOptions) {
            const modules = appOptions.modules ?? [];
            const routes = [...modules.flatMap((module) => module.routes ?? []), ...(options.routes ?? [])];
            const bindings: RouteBindings = Object.assign(
                {},
                ...modules.map((module) => module.bindings),
                options.bindings,
            );
            const history = createWebHistory(options.basePath ?? Aerogel.basePath);
            const router = createRouter({ routes, history });

            if (!UI.hasComponent('router-link')) {
                UI.registerComponent('router-link', RouterLink);
            }

            Router.use(router, { bindings });
            app.use(router);

            setMarkdownRouter({
                resolve: (route) => router.resolve({ name: route }).href,

                async visit(route) {
                    await router.push({ name: route });
                },
            });

            AutoLinking.registerResolver('default', (url) => {
                if (urlRoot(url) !== document.location.origin) {
                    return null;
                }

                const { path = '', query, fragment } = urlParse(url) ?? {};

                if (path !== history.base && !path.startsWith(`${history.base}/`)) {
                    return null;
                }

                const routePath = path.slice(history.base.length) || '/';
                const destination = `${routePath}${query ? `?${query}` : ''}${fragment ? `#${fragment}` : ''}`;
                const route = router.resolve(destination);

                if (route.matched.length === 0 || isNotFoundRoute(route)) {
                    return null;
                }

                return () => router.push(destination);
            });

            await bootServices(app, services);
        },
    };
}

declare module '@aerogel/core' {
    interface Services extends RoutingServices {}
    interface AerogelModule {
        routes?: RouteRecordRaw[];
        bindings?: RouteBindings;
    }
}
