import Authenticator from '@aerogel/plugin-solid/auth/Authenticator';
import type {
    AuthenticatedIdentity,
    AuthenticatorCapabilities,
    AuthenticatorLoginOptions,
} from '@aerogel/plugin-solid/auth/Authenticator';

export interface FakeAuthenticatorOptions {
    capabilities?: Partial<AuthenticatorCapabilities>;
    storedSession?: boolean;
    login?: (loginUrl: string, options?: AuthenticatorLoginOptions) => Promise<void>;
    logout?: () => Promise<void>;
    handleRedirect?: (url: string) => Promise<AuthenticatedIdentity | null>;
    dismissRedirect?: (url: string) => Promise<void>;
    restore?: () => Promise<AuthenticatedIdentity | null>;
    forgetStoredSession?: () => Promise<void>;
}

export default class FakeAuthenticator extends Authenticator {
    public readonly capabilities: AuthenticatorCapabilities;
    public storedSession: boolean;
    public forgottenCount = 0;

    private _login?: (loginUrl: string, options?: AuthenticatorLoginOptions) => Promise<void>;
    private _logout?: () => Promise<void>;
    private _handleRedirect?: (url: string) => Promise<AuthenticatedIdentity | null>;
    private _dismissRedirect?: (url: string) => Promise<void>;
    private _restore?: () => Promise<AuthenticatedIdentity | null>;
    private _forgetStoredSession?: () => Promise<void>;

    constructor(options: FakeAuthenticatorOptions = {}) {
        super();

        this.capabilities = {
            silentRestoreLeavesPage: options.capabilities?.silentRestoreLeavesPage ?? false,
            promptLogin: options.capabilities?.promptLogin ?? false,
            staticClient: options.capabilities?.staticClient ?? false,
        };
        this.storedSession = options.storedSession ?? false;
        this._login = options.login;
        this._logout = options.logout;
        this._handleRedirect = options.handleRedirect;
        this._dismissRedirect = options.dismissRedirect;
        this._restore = options.restore;
        this._forgetStoredSession = options.forgetStoredSession;
    }

    public async login(loginUrl: string, options?: AuthenticatorLoginOptions): Promise<void> {
        if (this._login) {
            return this._login(loginUrl, options);
        }

        throw new Error('Fake authenticator cannot log in');
    }

    public async logout(): Promise<void> {
        if (this._logout) {
            await this._logout();
        }

        this.clearAuthenticatedFetch();
    }

    public async handleRedirect(url: string): Promise<AuthenticatedIdentity | null> {
        const identity = this._handleRedirect ? await this._handleRedirect(url) : null;

        if (identity) {
            await this.initAuthenticatedFetch(identity.fetch);
        }

        return identity;
    }

    public override async dismissRedirect(url: string): Promise<void> {
        await this._dismissRedirect?.(url);
    }

    public async restore(): Promise<AuthenticatedIdentity | null> {
        const identity = this._restore ? await this._restore() : null;

        if (identity) {
            await this.initAuthenticatedFetch(identity.fetch);
        }

        return identity;
    }

    public async hasStoredSession(): Promise<boolean> {
        return this.storedSession;
    }

    public override async forgetStoredSession(): Promise<void> {
        this.forgottenCount++;
        this.storedSession = false;

        await this._forgetStoredSession?.();
    }

    public async triggerSessionEnded(): Promise<void> {
        await this.endSession();
    }
}
