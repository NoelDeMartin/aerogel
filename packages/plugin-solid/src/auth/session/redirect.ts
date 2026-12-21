import { OIDC_QUERY_PARAMETERS } from '@aerogel/core';
import AuthenticationFailedError from '@aerogel/plugin-solid/errors/AuthenticationFailedError';

const EXPIRED_ERRORS = new Set([
    'login_required',
    'interaction_required',
    'consent_required',
    'account_selection_required',
]);

const CANCELLED_ERROR = 'access_denied';

export function clearProviderParamsFromLocation(): void {
    if (typeof globalThis.location === 'undefined' || typeof globalThis.history === 'undefined') {
        return;
    }

    const url = new URL(globalThis.location.href);
    let changed = false;

    for (const param of OIDC_QUERY_PARAMETERS) {
        if (url.searchParams.has(param)) {
            url.searchParams.delete(param);
            changed = true;
        }
    }

    if (changed) {
        globalThis.history.replaceState(globalThis.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    }
}

export type ProviderErrorOutcome =
    | { kind: 'expired' }
    | { kind: 'cancelled' }
    | { kind: 'provider-error'; error: AuthenticationFailedError };

export function isReturningFromProvider(url: string): boolean {
    try {
        const parsed = new URL(url);

        return (
            parsed.searchParams.has('state') && (parsed.searchParams.has('code') || parsed.searchParams.has('error'))
        );
    } catch {
        return false;
    }
}

export function getProviderError(url: string): { code: string; description: string | null } | null {
    try {
        const parsed = new URL(url);
        const code = parsed.searchParams.get('error');

        if (!code) {
            return null;
        }

        return {
            code,
            description: parsed.searchParams.get('error_description'),
        };
    } catch {
        return null;
    }
}

export function classifyProviderError(code: string, description?: string | null): ProviderErrorOutcome {
    if (EXPIRED_ERRORS.has(code)) {
        return { kind: 'expired' };
    }

    if (code === CANCELLED_ERROR) {
        return { kind: 'cancelled' };
    }

    return {
        kind: 'provider-error',
        error: new AuthenticationFailedError(`The identity provider answered "${code}"`, description),
    };
}
