import { Authenticator } from '@aerogel/plugin-solid';
import type { AuthenticatedIdentity, AuthenticatorCapabilities } from '@aerogel/plugin-solid';

export default class ExpiredAuthenticator extends Authenticator {
    public readonly capabilities: AuthenticatorCapabilities = {
        silentRestoreLeavesPage: false,
        promptLogin: false,
        staticClient: false,
    };

    public async login(): Promise<void> {
        // Nothing to do here
    }

    public async logout(): Promise<void> {
        // Nothing to do here
    }

    public async handleRedirect(): Promise<AuthenticatedIdentity | null> {
        return null;
    }

    public async restore(): Promise<AuthenticatedIdentity | null> {
        return null;
    }

    public async hasStoredSession(): Promise<boolean> {
        return true;
    }
}
