import { appNamespace } from '@aerogel/core/utils/app';
import { Storage } from '@noeldemartin/utils';
import Aerogel from 'virtual:aerogel';

export const OIDC_QUERY_PARAMETERS = ['code', 'state', 'error', 'error_description', 'iss'] as const;

const OIDC_PARAMS = new Set<string>(OIDC_QUERY_PARAMETERS);

function normalizeBasePath(basePath?: string): string {
    if (!basePath || basePath === '/') {
        return '/';
    }

    return basePath.endsWith('/') ? basePath : `${basePath}/`;
}

function stripBasePath(pathname: string, basePath: string): string {
    if (basePath !== '/' && pathname.startsWith(basePath)) {
        return pathname.substring(basePath.length - 1);
    }

    if (pathname === basePath.slice(0, -1)) {
        return '/';
    }

    return pathname || '/';
}

export interface RedirectRoute {
    path: string;
    query?: Record<string, string>;
    hash?: string;
}

export interface RememberRedirectRouteOptions {
    overwrite?: boolean;
}

export function redirectRouteKey(): string {
    return `${appNamespace()}:redirect-route`;
}

export function static404RedirectKey(): string {
    return `${appNamespace()}:static-404-redirect`;
}

export function rememberRedirectRoute(route?: RedirectRoute, options: RememberRedirectRouteOptions = {}): void {
    if (route) {
        Storage.set(redirectRouteKey(), route);

        return;
    }

    if (typeof globalThis.location === 'undefined' || (!options.overwrite && Storage.has(redirectRouteKey()))) {
        return;
    }

    const url = new URL(globalThis.location.href);
    const basePath = normalizeBasePath(Aerogel.basePath);
    const path = stripBasePath(url.pathname, basePath);
    const query: Record<string, string> = {};

    url.searchParams.forEach((value, key) => {
        if (!OIDC_PARAMS.has(key)) {
            query[key] = value;
        }
    });

    Storage.set<RedirectRoute>(redirectRouteKey(), {
        path,
        query,
        hash: url.hash,
    });
}

export function pullRedirectRoute(): RedirectRoute | null {
    return Storage.pull<RedirectRoute>(redirectRouteKey()) ?? null;
}

export function pullStatic404Redirect(): RedirectRoute | null {
    return Storage.pull<RedirectRoute>(static404RedirectKey()) ?? null;
}

export function discardRedirectRoute(): void {
    Storage.remove(redirectRouteKey());
}
