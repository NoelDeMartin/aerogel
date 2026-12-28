import { Authenticator } from '@aerogel/plugin-solid';
import type { AuthenticatedIdentity, AuthenticatorCapabilities } from '@aerogel/plugin-solid';
import type { OAuthSession } from '@atproto/oauth-client-browser';
import { silenced } from '@noeldemartin/utils';

import type AtprotoAccounts from './AtprotoAccounts';

const SESSION_KEY = 'aerogel:atproto:did';

export default class AtprotoAuthenticator extends Authenticator {
    public readonly capabilities: AuthenticatorCapabilities = {
        silentRestoreLeavesPage: false,
        promptLogin: false,
        staticClient: false,
    };

    private session: OAuthSession | null = null;

    public constructor(private accounts: AtprotoAccounts) {
        super();

        accounts.onSessionDeleted = (did) => {
            if (this.session?.did !== did) {
                return;
            }

            this.setSession(null);

            void this.endSession();
        };
    }

    public async login(identifier: string): Promise<void> {
        const client = await this.accounts.getOAuthClient();

        await client.signInRedirect(identifier.trim().replace(/^@/, ''));
    }

    public async logout(): Promise<void> {
        const session = this.session;

        this.setSession(null);
        this.clearAuthenticatedFetch();

        session && (await silenced(session.signOut()));
    }

    public async handleRedirect(url: string): Promise<AuthenticatedIdentity | null> {
        const client = await this.accounts.getOAuthClient();
        const { session } = await client.callback(new URL(url).searchParams);

        return this.startSession(session);
    }

    public async restore(): Promise<AuthenticatedIdentity | null> {
        const did = localStorage.getItem(SESSION_KEY);
        const client = await this.accounts.getOAuthClient();

        return did ? this.startSession(await client.restore(did)) : null;
    }

    public async hasStoredSession(): Promise<boolean> {
        return localStorage.getItem(SESSION_KEY) !== null;
    }

    public override async forgetStoredSession(): Promise<void> {
        localStorage.removeItem(SESSION_KEY);
    }

    private async startSession(session: OAuthSession): Promise<AuthenticatedIdentity> {
        this.setSession(session);
        localStorage.setItem(SESSION_KEY, session.did);

        // This is only used for resources outside of atproto (such as images), so it doesn't include any credentials.
        const fetch = globalThis.fetch.bind(globalThis);

        await this.initAuthenticatedFetch(fetch);

        return { webId: session.did, fetch };
    }

    private setSession(session: OAuthSession | null): void {
        this.session = session;
        this.accounts.setSession(session);
    }
}
