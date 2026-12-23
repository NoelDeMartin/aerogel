import Authenticator from '@aerogel/plugin-solid/auth/Authenticator';
import type {
    AuthenticatedIdentity,
    AuthenticatorCapabilities,
    AuthenticatorLoginOptions,
} from '@aerogel/plugin-solid/auth/Authenticator';
import type { WorkerCredentials } from '@aerogel/plugin-solid/workers/types';
import type { Fetch } from '@noeldemartin/solid-utils';
import { after, fail } from '@noeldemartin/utils';
import AerogelSolid from 'virtual:aerogel-solid';

import type UvdslSession from './UvdslAuthenticator.lazy';

export default class UvdslAuthenticator extends Authenticator {
    public readonly capabilities: AuthenticatorCapabilities = {
        silentRestoreLeavesPage: false,
        promptLogin: false,
        staticClient: false,
    };

    private session?: UvdslSession;

    public async login(loginUrl: string, options: AuthenticatorLoginOptions = {}): Promise<void> {
        const session = await this.getSession();
        const redirectUrl = options.redirectUrl ?? AerogelSolid.clientID?.redirect_uris[0] ?? globalThis.location.href;

        await session.login(loginUrl, redirectUrl);

        // Browser should redirect, so just make it wait for a while.
        await after({ seconds: 60 });

        return fail("Browser should have redirected, but it didn't");
    }

    public async logout(): Promise<void> {
        if (this.session) {
            await this.session.logout();
        }

        this.clearAuthenticatedFetch();
    }

    public async handleRedirect(_: string): Promise<AuthenticatedIdentity | null> {
        const session = await this.getSession();

        await session.handleRedirectFromLogin();

        return this.identityFromSession(session);
    }

    public async restore(): Promise<AuthenticatedIdentity | null> {
        const session = await this.getSession();

        await session.restore();

        return this.identityFromSession(session);
    }

    public async hasStoredSession(): Promise<boolean> {
        const session = await this.getSession();

        return session.hasStoredSession();
    }

    public override async forgetStoredSession(): Promise<void> {
        const session = await this.getSession();

        await session.forgetStoredSession();
    }

    public override async getWorkerCredentials(): Promise<WorkerCredentials | null> {
        if (!this.session?.isActive) {
            return null;
        }

        if (this.session.isExpired()) {
            await this.session.restore();
        }

        const tokenDetails = this.session.getTokenDetails();

        return tokenDetails ? { session: 'uvdsl', data: tokenDetails } : null;
    }

    protected async getSession(): Promise<UvdslSession> {
        if (this.session) {
            return this.session;
        }

        const { default: Session } = await import('./UvdslAuthenticator.lazy');
        const session = new Session({
            onSessionStateChange: () => {
                if (!session.isActive) {
                    void this.endSession();
                }
            },
        });

        this.session = session;

        return session;
    }

    private async identityFromSession(session: UvdslSession): Promise<AuthenticatedIdentity | null> {
        if (!session.isActive || !session.webId) {
            return null;
        }

        const fetch: Fetch = (input: RequestInfo, init?: RequestInit) => session.authFetch(input, init);

        await this.initAuthenticatedFetch(fetch);

        return {
            webId: session.webId,
            fetch,
        };
    }
}
