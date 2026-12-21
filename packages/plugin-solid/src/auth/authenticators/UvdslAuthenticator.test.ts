import UvdslAuthenticator from '@aerogel/plugin-solid/auth/authenticators/UvdslAuthenticator';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

const mockUvdslSession = {
    isActive: false,
    webId: undefined as string | undefined,
    login: vi.fn(),
    logout: vi.fn(),
    handleRedirectFromLogin: vi.fn(),
    restore: vi.fn(),
    authFetch: vi.fn(),
    hasStoredSession: vi.fn(),
    forgetStoredSession: vi.fn(),
};

vi.mock('@aerogel/plugin-solid/auth/authenticators/UvdslAuthenticator.lazy', () => ({
    default: class {
        constructor() {
            return mockUvdslSession;
        }
    },
}));

describe('UvdslAuthenticator', () => {
    let authenticator: UvdslAuthenticator;

    beforeEach(() => {
        mockUvdslSession.isActive = false;
        mockUvdslSession.webId = undefined;
        authenticator = new UvdslAuthenticator();
    });

    it('completes a first-login redirect without any previousSession', async () => {
        // Arrange
        mockUvdslSession.handleRedirectFromLogin.mockImplementationOnce(async () => {
            mockUvdslSession.isActive = true;
            mockUvdslSession.webId = 'https://alice.example/profile/card#me';
        });

        // Act
        const identity = await authenticator.handleRedirect('https://app.example/?code=123&state=abc');

        // Assert
        expect(mockUvdslSession.handleRedirectFromLogin).toHaveBeenCalledOnce();
        expect(identity?.webId).toBe('https://alice.example/profile/card#me');
        expect(identity?.fetch).toBeTypeOf('function');
    });

    it('delegates hasStoredSession to the session store', async () => {
        mockUvdslSession.hasStoredSession.mockResolvedValueOnce(true);

        expect(await authenticator.hasStoredSession()).toBe(true);
    });

    it('delegates forgetStoredSession to the session store', async () => {
        await authenticator.forgetStoredSession();

        expect(mockUvdslSession.forgetStoredSession).toHaveBeenCalledOnce();
    });
});
