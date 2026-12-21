import InruptAuthenticator from '@aerogel/plugin-solid/auth/authenticators/InruptAuthenticator';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

const mockSession = {
    info: { isLoggedIn: false, webId: undefined as string | undefined },
    fetch: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    handleIncomingRedirect: vi.fn(),
    events: { on: vi.fn() },
};

vi.mock('@aerogel/plugin-solid/auth/authenticators/InruptAuthenticator.lazy', () => ({
    Session: class {
        constructor() {
            return mockSession;
        }
    },
}));

describe('InruptAuthenticator', () => {
    let authenticator: InruptAuthenticator;

    beforeEach(() => {
        mockSession.info = { isLoggedIn: false, webId: undefined };
        authenticator = new InruptAuthenticator();
    });

    it('advertises all capabilities', () => {
        expect(authenticator.capabilities).toEqual({
            silentRestoreLeavesPage: true,
            promptLogin: true,
            staticClient: true,
        });
    });

    it('passes prompt=login, clientId, tokenType, and redirectUrl to session.login', async () => {
        // Arrange
        mockSession.login.mockRejectedValueOnce(new Error('stop-before-wait'));

        // Act
        await expect(
            authenticator.login('https://idp.example', {
                askForCredentials: true,
                clientId: 'static-client-id',
                tokenType: 'Bearer',
                redirectUrl: 'https://app.example/callback',
            }),
        ).rejects.toThrow('stop-before-wait');

        // Assert
        expect(mockSession.login).toHaveBeenCalledWith({
            oidcIssuer: 'https://idp.example',
            clientId: 'static-client-id',
            tokenType: 'Bearer',
            redirectUrl: 'https://app.example/callback',
            prompt: 'login',
        });
    });

    it('handles incoming redirect and returns identity when logged in', async () => {
        // Arrange
        mockSession.handleIncomingRedirect.mockResolvedValueOnce({
            isLoggedIn: true,
            webId: 'https://alice.example/profile/card#me',
        });

        // Act
        const identity = await authenticator.handleRedirect('https://app.example/?code=123&state=abc');

        // Assert
        expect(mockSession.handleIncomingRedirect).toHaveBeenCalledWith({
            url: 'https://app.example/?code=123&state=abc',
        });
        expect(identity).toEqual({
            webId: 'https://alice.example/profile/card#me',
            fetch: mockSession.fetch,
        });
    });

    it('dismisses error redirect through handleIncomingRedirect', async () => {
        // Arrange
        mockSession.handleIncomingRedirect.mockResolvedValueOnce(undefined);

        // Act
        await authenticator.dismissRedirect('https://app.example/?error=access_denied&state=abc');

        // Assert
        expect(mockSession.handleIncomingRedirect).toHaveBeenCalledWith({
            url: 'https://app.example/?error=access_denied&state=abc',
        });
    });

    it('restores previous session with restorePreviousSession=true', async () => {
        // Arrange
        mockSession.handleIncomingRedirect.mockResolvedValueOnce({
            isLoggedIn: true,
            webId: 'https://alice.example/profile/card#me',
        });

        // Act
        const identity = await authenticator.restore();

        // Assert
        expect(mockSession.handleIncomingRedirect).toHaveBeenCalledWith({
            restorePreviousSession: true,
            url: globalThis.location.href,
        });
        expect(identity).toEqual({
            webId: 'https://alice.example/profile/card#me',
            fetch: mockSession.fetch,
        });
    });

    it('detects whether a stored session exists', async () => {
        expect(await authenticator.hasStoredSession()).toBe(false);

        localStorage.setItem('solidClientAuthn:currentSession', 'session-1');

        expect(await authenticator.hasStoredSession()).toBe(true);
    });

    it('removes only Inrupt library keys when forgetting stored session', async () => {
        // Arrange
        localStorage.setItem('solidClientAuthn:currentSession', 'session-1');
        localStorage.setItem('solidClientAuthenticationUser:session-1', '{}');
        localStorage.setItem('issuerConfig:https://idp.example/', '{}');
        localStorage.setItem('oidc.user:https://idp.example/:client-123', '{}');
        localStorage.setItem('app:other-key', 'keep-me');

        // Act
        await authenticator.forgetStoredSession();

        // Assert
        expect(localStorage.length).toBe(1);
        expect(localStorage.getItem('app:other-key')).toBe('keep-me');
    });
});
