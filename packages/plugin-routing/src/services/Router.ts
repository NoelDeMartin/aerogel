import {
    App,
    Events,
    Service,
    computedAsync,
    focusElement,
    pullRedirectRoute,
    pullStatic404Redirect,
} from '@aerogel/core';
import type { RedirectRoute } from '@aerogel/core';
import BindingNotFound from '@aerogel/plugin-routing/utils/BindingNotFound';
import { computedRouteParams, isNotFoundRoute } from '@aerogel/plugin-routing/utils/internal';
import { bindingNotFound } from '@aerogel/plugin-routing/utils/routes';
import { resolveModelBinding } from '@aerogel/plugin-routing/utils/soukai';
import { reactiveModel } from '@aerogel/reactivity';
import {
    PromisedValue,
    facade,
    isInstanceOf,
    objectOnly,
    silenced,
    toError,
    urlParse,
    urlRoot,
} from '@noeldemartin/utils';
import { Model, isModelClass } from 'soukai-bis';
import type { ModelConstructor } from 'soukai-bis';
import { computed, nextTick, ref, shallowRef, unref, watch } from 'vue';
import type { ComputedRef, Ref, WatchStopHandle } from 'vue';
import { START_LOCATION } from 'vue-router';
import type {
    RouteLocationNormalized,
    RouteLocationNormalizedLoaded,
    RouteLocationResolved,
    RouteParamValue,
    RouteParams,
    Router,
} from 'vue-router';

export type LoadedRoute = Omit<RouteLocationNormalizedLoaded, 'params'> & {
    rawParams: RouteParams;
    params?: Record<string, unknown>;
};
export type RouteBinding = ModelConstructor | ((slug: string, params: Record<string, unknown>) => unknown);
export type RouteBindings = Record<string, RouteBinding>;

export class RouterService extends Service {
    public readonly currentRoute: ComputedRef<LoadedRoute | null>;
    public readonly routesParams: Ref<Record<string, Record<string, unknown>>>;
    protected router: Ref<Router | null>;
    protected bindings: RouteBindings;
    protected history: string[];
    protected routesStopWatchers: Record<string, WatchStopHandle[]>;

    constructor() {
        super();

        this.router = shallowRef(null);
        this.bindings = {};
        this.history = [];
        this.routesStopWatchers = {};
        this.routesParams = shallowRef({});
        this.currentRoute = computed(() => {
            const router = this.router.value;
            const routesParams = this.routesParams.value;

            if (!router) {
                return null;
            }

            const route = unref(router.currentRoute);

            return {
                ...route,
                params: routesParams?.[route.fullPath],
                rawParams: route.params,
            };
        });
    }

    public use(router: Router, options: { bindings?: RouteBindings } = {}): void {
        this.router.value = router;
        this.bindings = options.bindings ?? {};

        const removeRedirectGuard = router.beforeEach(() => {
            removeRedirectGuard();

            return pullStatic404Redirect() ?? this.consumeRedirectRoute() ?? undefined;
        });
        router.beforeEach((to) => this.onEnterRoute(to));
        router.afterEach((to, from, failure) => {
            if (failure || from === START_LOCATION || to.path === from.path) {
                return;
            }

            void this.focusPage();
        });
    }

    public resolveAppRoute(url: string): RouteLocationResolved | null {
        const router = this.router.value;

        if (!router || typeof document === 'undefined' || urlRoot(url) !== document.location.origin) {
            return null;
        }

        const { path = '', query, fragment } = urlParse(url) ?? {};
        const base = router.options.history.base;

        if (path !== base && !path.startsWith(`${base}/`)) {
            return null;
        }

        const routePath = path.slice(base.length) || '/';
        const destination = `${routePath}${query ? `?${query}` : ''}${fragment ? `#${fragment}` : ''}`;
        const route = router.resolve(destination);

        return route.matched.length === 0 || isNotFoundRoute(route) ? null : route;
    }

    protected override async boot(): Promise<void> {
        const solid = App.service('$solid');

        if (solid) {
            void silenced(Promise.all([solid.booted, solid.sessionRestored]).then(() => this.restoreRedirectRoute()));
        }

        Events.on('auth:login', () => this.restoreRedirectRoute());
        Events.on('purge-storage', () => this.push({ name: 'home' }));
    }

    protected override __get(property: string): unknown {
        return this.router.value
            ? (super.__get(property) ?? Reflect.get(this.router.value, property))
            : super.__get(property);
    }

    protected async focusPage(): Promise<void> {
        if (!globalThis.document) {
            return;
        }

        const previouslyFocusedElement = document.activeElement;

        await nextTick();

        const main = document.querySelector('main');
        const pageTookFocus =
            document.activeElement !== previouslyFocusedElement && main?.contains(document.activeElement);

        if (!main || pageTookFocus) {
            return;
        }

        focusElement(main.querySelector('h1') ?? main, { preventScroll: true });
    }

    protected async onEnterRoute(route: RouteLocationNormalized): Promise<void> {
        const { fullPath, params } = route;

        if (fullPath in this.routesParams.value) {
            return;
        }

        const resolvedParams: Record<string, unknown> = {};
        const stopWatchers: WatchStopHandle[] = [];

        for (const [paramName, paramValue] of Object.entries(params)) {
            const resolvedValue = await this.resolveBinding(route, paramName, paramValue, resolvedParams);
            const stopWatcher = watch(resolvedValue, (newValue) => {
                this.routesParams.value = {
                    ...this.routesParams.value,
                    [fullPath]: {
                        ...this.routesParams.value[fullPath],
                        [paramName]: newValue,
                    },
                };
            });

            stopWatchers.push(stopWatcher);

            resolvedParams[paramName] = resolvedValue.value;
        }

        this.routesStopWatchers[fullPath] = stopWatchers;

        this.history = this.history.slice(0, 3);
        this.history.unshift(fullPath);

        const routesParams = {
            ...this.routesParams.value,
            [fullPath]: {
                ...resolvedParams,
                ...this.routesParams.value[fullPath],
            },
        };

        for (const routePath in routesParams) {
            if (this.history.includes(routePath)) {
                continue;
            }

            this.routesStopWatchers[routePath]?.forEach((stop) => stop());
        }

        this.routesParams.value = objectOnly(routesParams, this.history);
        this.routesStopWatchers = objectOnly(this.routesStopWatchers, this.history);
    }

    protected restoreRedirectRoute(): void {
        const route = this.consumeRedirectRoute();

        if (route) {
            void App.whenReady(() => this.replace(route));
        }
    }

    protected consumeRedirectRoute(): RedirectRoute | null {
        const solid = App.service('$solid');

        if (solid && (solid.status === 'unknown' || solid.status === 'connecting')) {
            return null;
        }

        if (solid?.authFailed() && solid.disconnectedReason !== 'session-expired') {
            return null;
        }

        return pullRedirectRoute();
    }

    protected async resolveBinding(
        route: RouteLocationNormalized,
        name: string,
        value: RouteParamValue | RouteParamValue[],
        resolvedParams: Record<string, unknown>,
    ): Promise<Ref<unknown>> {
        const binding = this.bindings[name];

        if (Array.isArray(value) || !binding) {
            return ref(value);
        }

        await App.ready;

        const parentNames = Object.keys(resolvedParams);
        const otherParams = computedRouteParams(route.fullPath, parentNames, this.routesParams, resolvedParams);
        const initialValue = new PromisedValue<unknown>();
        const computedBinding = computedAsync(async () => {
            try {
                const result = Object.values(otherParams.value).some((param) => param instanceof BindingNotFound)
                    ? bindingNotFound(value)
                    : isModelClass(binding)
                      ? await resolveModelBinding({
                            modelClass: binding,
                            bindingName: name,
                            slug: value,
                            route,
                            parentParams: otherParams.value,
                        })
                      : await binding(value, otherParams.value);

                initialValue.isSettled() || initialValue.resolve(result);

                return result;
            } catch (error) {
                initialValue.isSettled() || initialValue.reject(toError(error));

                throw error;
            }
        });

        const resolvedInitialValue = await initialValue;

        return computed(() => {
            const resolvedValue = computedBinding.value ?? resolvedInitialValue;

            return isInstanceOf(resolvedValue, Model) ? reactiveModel(resolvedValue) : resolvedValue;
        });
    }
}

export interface RouterService extends Omit<Router, 'currentRoute'> {}

export default facade(RouterService);
