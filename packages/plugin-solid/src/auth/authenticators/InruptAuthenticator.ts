import Authenticator from '@aerogel/plugin-solid/auth/Authenticator';
import type {
    AuthenticatedIdentity,
    AuthenticatorCapabilities,
    AuthenticatorLoginOptions,
} from '@aerogel/plugin-solid/auth/Authenticator';
import type { ILoginInputOptions, Session } from '@inrupt/solid-client-authn-browser';
import { after, fail, objectWithoutEmpty } from '@noeldemartin/utils';
import AerogelSolid from 'virtual:aerogel-solid';

const CURRENT_SESSION_KEY = 'solidClientAuthn:currentSession';
const LIBRARY_KEY_PREFIXES = ['solidClientAuthn:', 'solidClientAuthenticationUser:', 'issuerConfig:', 'oidc.'];

export default class InruptAuthenticator extends Authenticator {
    public readonly capabilities: AuthenticatorCapabilities = {
        silentRestoreLeavesPage: true,
        promptLogin: true,
        staticClient: true,
    };

    private session?: Session;

    public async login(loginUrl: string, options: AuthenticatorLoginOptions = {}): Promise<void> {
        const session = await this.getSession();
        const clientId = options.clientId ?? AerogelSolid.clientID?.client_id;
        const redirectUrl = options.redirectUrl ?? AerogelSolid.clientID?.redirect_uris[0];
        const loginOptions: ILoginInputOptions = objectWithoutEmpty({
            oidcIssuer: loginUrl,
            clientId,
            clientName: options.clientId ? undefined : AerogelSolid.clientID?.client_name,
            redirectUrl,
            tokenType: options.tokenType,
            prompt: options.askForCredentials ? 'login' : undefined,
        });

        await session.login(loginOptions);

        // Browser should redirect, so just make it wait for a while.
        await after({ seconds: 60 });

        return fail("Browser should have redirected, but it didn't");
    }

    public async logout(): Promise<void> {
        if (this.session?.info.isLoggedIn) {
            await this.session.logout({ logoutType: 'app' });
        }

        this.clearAuthenticatedFetch();
    }

    public async handleRedirect(url: string): Promise<AuthenticatedIdentity | null> {
        const session = await this.getSession();
        const info = await session.handleIncomingRedirect({ url });

        return this.identityFromSession(session, info);
    }

    public override async dismissRedirect(url: string): Promise<void> {
        const session = await this.getSession();

        await session.handleIncomingRedirect({ url });
    }

    public async restore(): Promise<AuthenticatedIdentity | null> {
        const session = await this.getSession();
        const info = await session.handleIncomingRedirect({
            restorePreviousSession: true,
            url: globalThis.location.href,
        });

        return this.identityFromSession(session, info);
    }

    public async hasStoredSession(): Promise<boolean> {
        return typeof localStorage !== 'undefined' && localStorage.getItem(CURRENT_SESSION_KEY) !== null;
    }

    public override async forgetStoredSession(): Promise<void> {
        if (typeof localStorage === 'undefined') {
            return;
        }

        const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter(
            (key): key is string => key !== null && LIBRARY_KEY_PREFIXES.some((prefix) => key.startsWith(prefix)),
        );

        for (const key of keys) {
            localStorage.removeItem(key);
        }
    }

    protected async getSession(): Promise<Session> {
        if (this.session) {
            return this.session;
        }

        const { Session } = await import('./InruptAuthenticator.lazy');
        const session = new Session();

        session.events.on('sessionExpired', () => void this.endSession());

        this.session = session;

        return session;
    }

    private async identityFromSession(session: Session, info?: Session['info']): Promise<AuthenticatedIdentity | null> {
        const resolved = info ?? session.info;

        if (!resolved.isLoggedIn || !resolved.webId) {
            return null;
        }

        await this.initAuthenticatedFetch(session.fetch);

        return {
            webId: resolved.webId,
            fetch: session.fetch,
        };
    }
}
