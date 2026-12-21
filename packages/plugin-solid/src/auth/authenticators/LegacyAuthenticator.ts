import { persistent } from '@aerogel/core';
import Authenticator from '@aerogel/plugin-solid/auth/Authenticator';
import type {
    AuthenticatedIdentity,
    AuthenticatorCapabilities,
    AuthenticatorLoginOptions,
} from '@aerogel/plugin-solid/auth/Authenticator';
import AuthenticationFailedError from '@aerogel/plugin-solid/errors/AuthenticationFailedError';
import type { Fetch } from '@noeldemartin/solid-utils';
import { after } from '@noeldemartin/utils';
import type { UnwrapNestedRefs } from 'vue';

interface Data {
    webId?: string;
    loginUrl?: string;
}

export default class LegacyAuthenticator extends Authenticator {
    public readonly capabilities: AuthenticatorCapabilities = {
        silentRestoreLeavesPage: false,
        promptLogin: false,
        staticClient: false,
    };

    private store: UnwrapNestedRefs<Data>;

    constructor() {
        super();

        this.store = persistent('legacy-authenticator', {});
    }

    public async login(loginUrl: string, { user }: AuthenticatorLoginOptions = {}): Promise<void> {
        const { SolidAuthClient } = await import('./LegacyAuthenticator.lazy');

        this.store.webId = user?.webId;
        this.store.loginUrl = user?.oidcIssuerUrl ?? loginUrl;

        const result = await SolidAuthClient.login(this.store.loginUrl);

        if (result === null) {
            delete this.store.webId;
            delete this.store.loginUrl;

            throw new AuthenticationFailedError('Could not log in with Solid using the legacy authenticator');
        }

        // Browser should redirect, so just make it wait for a while.
        await after({ seconds: 60 });

        throw new Error("Browser should have redirected, but it didn't");
    }

    public async logout(): Promise<void> {
        const { SolidAuthClient } = await import('./LegacyAuthenticator.lazy');

        delete this.store.webId;
        delete this.store.loginUrl;

        await SolidAuthClient.logout();

        this.clearAuthenticatedFetch();
    }

    public async handleRedirect(_: string): Promise<AuthenticatedIdentity | null> {
        return this.restore();
    }

    public async restore(): Promise<AuthenticatedIdentity | null> {
        if (!this.store.loginUrl) {
            return null;
        }

        const { SolidAuthClient } = await import('./LegacyAuthenticator.lazy');
        const session = await SolidAuthClient.currentSession();
        const webId = session?.webId ?? this.store.webId;

        if (!webId) {
            return null;
        }

        const fetch: Fetch = (input: RequestInfo, options?: RequestInit) =>
            SolidAuthClient.fetch(input, options as object | undefined);

        await this.initAuthenticatedFetch(fetch);

        return { webId, fetch };
    }

    public async hasStoredSession(): Promise<boolean> {
        return Boolean(this.store.loginUrl);
    }

    public override async forgetStoredSession(): Promise<void> {
        delete this.store.webId;
        delete this.store.loginUrl;
    }
}
