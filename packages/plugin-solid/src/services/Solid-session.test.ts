import { App, Errors, Events, pullRedirectRoute, rememberRedirectRoute } from '@aerogel/core';
import { registerAuthenticator, registerAuthenticators } from '@aerogel/plugin-solid/auth';
import FakeAuthenticator from '@aerogel/plugin-solid/auth/authenticators/FakeAuthenticator';
import type { FakeAuthenticatorOptions } from '@aerogel/plugin-solid/auth/authenticators/FakeAuthenticator';
import {
    fullProfile,
    otherWebId,
    shallowProfile,
    webId,
} from '@aerogel/plugin-solid/services/testing/fixtures/profiles';
import {
    NetworkRequestFailed,
    Unauthorized,
    UnsuccessfulNetworkRequest,
    fetchLoginUserProfile,
} from '@noeldemartin/solid-utils';
import { PromisedValue } from '@noeldemartin/utils';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { SolidService } from './Solid';

vi.mock('@noeldemartin/solid-utils', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    fetchLoginUserProfile: vi.fn(),
}));

describe('Solid session', () => {
    let solid: SolidService;

    beforeEach(() => {
        solid = new SolidService();

        history.replaceState(null, '', '/');
        registerAuthenticator('default', new FakeAuthenticator());
    });

    it('transitions to started-offline without calling restore when offline with a previousSession', async () => {
        // Arrange
        const restore = vi.fn();
        const authenticator = new FakeAuthenticator({ restore, storedSession: true });

        registerAuthenticator('default', authenticator);
        vi.spyOn(solid as unknown as { isOnline: () => boolean }, 'isOnline').mockReturnValue(false);

        solid.setState({
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
        });
        Errors.booted.resolve();

        // Act
        await solid.launch();

        // Assert
        expect(restore).not.toHaveBeenCalled();
        expect(solid.sessionState).toEqual({
            status: 'disconnected',
            reason: 'started-offline',
            user: fullProfile,
            error: null,
        });
    });

    it('treats pendingLogin on a plain load as unanswered, skips restore, and discards redirect route', async () => {
        // Arrange
        const restore = vi.fn();
        const authenticator = new FakeAuthenticator({ restore, storedSession: true });

        registerAuthenticator('default', authenticator);
        rememberRedirectRoute({ path: '/deep/link' });

        solid.setState({
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
            pendingLogin: { authenticator: 'default', loginUrl: 'https://idp.example', kind: 'login' },
        });
        Errors.booted.resolve();

        // Act
        await solid.launch();

        // Assert
        expect(restore).not.toHaveBeenCalled();
        expect(pullRedirectRoute()).toBeNull();
        expect(solid.pendingLogin).toBeNull();
        expect(solid.sessionState).toEqual({
            status: 'disconnected',
            reason: 'login-required',
            user: fullProfile,
            error: { kind: 'unanswered', loginUrl: 'https://idp.example' },
        });
        expect(solid.error).toContain("We didn't hear back");
    });

    it('clears pendingLogin after an unanswered boot so a follow-up reload restores normally', async () => {
        // Arrange
        const restore = vi.fn().mockResolvedValue({ webId, fetch: vi.fn() });
        const authenticator = new FakeAuthenticator({ restore, storedSession: true });

        authenticator.name = 'default';
        registerAuthenticator('default', authenticator);
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(fullProfile);

        solid.setState({
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
            pendingLogin: { authenticator: 'default', loginUrl: 'https://idp.example', kind: 'login' },
        });
        Errors.booted.resolve();

        // Act - First boot hits unanswered and clears pendingLogin
        await solid.launch();

        // Assert - First boot
        expect(restore).not.toHaveBeenCalled();
        expect(solid.pendingLogin).toBeNull();
        expect(solid.sessionError).toEqual({ kind: 'unanswered', loginUrl: 'https://idp.example' });

        // Act - Follow-up reload boots cleanly and restores the session
        const reloadedSolid = new SolidService();

        await reloadedSolid.launch();

        // Assert - Follow-up reload
        expect(restore).toHaveBeenCalledOnce();
        expect(reloadedSolid.status).toBe('connected');
    });

    it('preserves a deep-link redirect route when the provider answers that the session expired', async () => {
        // Arrange
        const dismissRedirect = vi.fn();
        const login = vi.fn().mockResolvedValue(undefined);
        const authenticator = new FakeAuthenticator({
            capabilities: { silentRestoreLeavesPage: true },
            storedSession: true,
            dismissRedirect,
            login,
            restore: async () => null,
        });

        authenticator.name = 'inrupt';
        registerAuthenticators({ inrupt: authenticator });
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(shallowProfile);

        // Simulate the initial silent restore departure from a deep link
        history.replaceState(null, '', '/posts/42?tab=details#top');
        rememberRedirectRoute();

        // Provider redirects back to base URL with login_required
        history.replaceState(null, '', '/?state=abc&error=login_required');
        solid.setState({
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'inrupt' },
            pendingLogin: { authenticator: 'inrupt', loginUrl: webId, kind: 'restore' },
        });
        Errors.booted.resolve();

        // Act
        await solid.launch();

        // Assert
        expect(dismissRedirect).toHaveBeenCalledOnce();
        expect(login).not.toHaveBeenCalled();
        expect(solid.disconnectedReason).toBe('session-expired');
        expect(pullRedirectRoute()).toEqual({
            path: '/posts/42',
            query: { tab: 'details' },
            hash: '#top',
        });
    });

    it('completes a first login via pendingLogin.authenticator without any previousSession', async () => {
        // Arrange
        const authFetch = vi.fn();
        const inrupt = new FakeAuthenticator({
            handleRedirect: async () => ({ webId, fetch: authFetch }),
        });

        inrupt.name = 'inrupt';
        registerAuthenticators({ inrupt });
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(fullProfile);

        solid.setState({
            pendingLogin: { authenticator: 'inrupt', loginUrl: 'https://alice.example', kind: 'login' },
        });
        history.replaceState(null, '', '/?state=abc&code=123');
        Errors.booted.resolve();

        // Act
        await solid.launch();

        // Assert
        expect(solid.status).toBe('connected');
        expect(solid.isLoggedIn()).toBe(true);
        expect(solid.previousSession).toEqual({
            profile: fullProfile,
            authenticator: 'inrupt',
            loginUrl: 'https://alice.example',
        });
        expect(solid.pendingLogin).toBeNull();
    });

    it('detects account mismatch against previousSession, logs out foreign session, and passes askForCredentials on reconnect', async () => {
        // Arrange
        const logout = vi.fn();
        const login = vi.fn().mockResolvedValue(undefined);
        const onMismatch = vi.fn();
        const authenticator = new FakeAuthenticator({
            capabilities: { promptLogin: true },
            logout,
            login,
            handleRedirect: async () => ({ webId: otherWebId, fetch: vi.fn() }),
        });

        authenticator.name = 'inrupt';
        registerAuthenticators({ inrupt: authenticator });
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(shallowProfile);

        Events.once('auth:account-mismatch', onMismatch);

        solid.setState({
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'inrupt' },
            pendingLogin: { authenticator: 'inrupt', loginUrl: webId, kind: 'login' },
        });
        history.replaceState(null, '', '/?state=abc&code=123');
        Errors.booted.resolve();

        // Act
        await solid.launch();

        // Assert
        expect(logout).toHaveBeenCalledOnce();
        expect(onMismatch).toHaveBeenCalledWith({ webId: otherWebId, expectedWebId: webId });
        expect(solid.previousSession?.profile).toEqual(fullProfile);
        expect(solid.sessionState).toEqual({
            status: 'disconnected',
            reason: 'account-mismatch',
            user: fullProfile,
            error: null,
        });

        // Act - Reconnect
        await solid.reconnect({ force: true });

        // Assert - Reconnect
        expect(login).toHaveBeenCalledWith('https://idp.example', expect.objectContaining({ askForCredentials: true }));
    });

    it('classifies a pod that refuses the session as login-required', async () => {
        // Arrange
        const authenticator = new FakeAuthenticator({
            restore: async () => ({ webId, fetch: vi.fn() }),
            storedSession: true,
        });

        authenticator.name = 'default';
        registerAuthenticator('default', authenticator);
        vi.mocked(fetchLoginUserProfile).mockRejectedValueOnce(new Unauthorized(webId));

        solid.setState({
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
        });
        Errors.booted.resolve();

        // Act
        await solid.launch();

        // Assert
        expect(solid.status).toBe('disconnected');
        expect(solid.disconnectedReason).toBe('login-required');
    });

    it('classifies an unreachable pod as pod-unreachable and reconnects in place', async () => {
        // Arrange
        const authenticator = new FakeAuthenticator({
            restore: async () => ({ webId, fetch: vi.fn() }),
            storedSession: true,
        });
        const unreachableError = new NetworkRequestFailed(webId, {
            cause: new UnsuccessfulNetworkRequest(webId, new Response(null, { status: 503 })),
        });
        const loginSpy = vi.spyOn(solid, 'login');

        authenticator.name = 'default';
        registerAuthenticator('default', authenticator);
        vi.mocked(fetchLoginUserProfile).mockRejectedValueOnce(unreachableError);

        solid.setState({
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
        });
        Errors.booted.resolve();

        // Act
        await solid.launch();

        // Assert
        expect(solid.status).toBe('disconnected');
        expect(solid.disconnectedReason).toBe('pod-unreachable');

        // Act - Reconnect
        vi.mocked(fetchLoginUserProfile).mockResolvedValueOnce(fullProfile);

        await solid.reconnect({ force: true });

        // Assert - Reconnect
        expect(loginSpy).not.toHaveBeenCalled();
        expect(solid.status).toBe('connected');
    });

    it('handles cancelled login return as disconnected / login-required', async () => {
        // Arrange
        const dismissRedirect = vi.fn();
        const login = vi.fn();
        const authenticator = new FakeAuthenticator({ dismissRedirect, login });

        authenticator.name = 'default';
        registerAuthenticator('default', authenticator);

        solid.setState({
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
            pendingLogin: { authenticator: 'default', loginUrl: webId, kind: 'login' },
        });
        history.replaceState(null, '', '/?state=abc&error=access_denied');
        Errors.booted.resolve();

        // Act
        await solid.launch();

        // Assert
        expect(dismissRedirect).toHaveBeenCalledOnce();
        expect(login).not.toHaveBeenCalled();
        expect(solid.sessionState).toEqual({
            status: 'disconnected',
            reason: 'login-required',
            user: fullProfile,
            error: null,
        });
    });

    it('keeps disconnected status and user while reconnecting with loginOngoing true', async () => {
        // Arrange
        let statusDuringLogin: string | undefined;
        let ongoingDuringLogin: boolean | undefined;
        const authenticator = new FakeAuthenticator({
            login: async () => {
                statusDuringLogin = solid.status;
                ongoingDuringLogin = solid.loginOngoing;
            },
        });

        authenticator.name = 'default';
        registerAuthenticator('default', authenticator);
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(shallowProfile);

        solid.setState({
            status: 'disconnected',
            disconnectedReason: 'login-required',
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
        });

        // Act
        await solid.reconnect({ force: true });

        // Assert
        expect(statusDuringLogin).toBe('disconnected');
        expect(ongoingDuringLogin).toBe(true);
        expect(solid.user).toEqual(fullProfile);
        expect(solid.loginOngoing).toBe(false);
    });

    it('discards the redirect route when a login fails before leaving the page', async () => {
        // Arrange
        const onError = vi.fn();

        registerAuthenticator('default', new FakeAuthenticator());
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(shallowProfile);
        history.replaceState(null, '', '/deep/link');

        solid.setState({
            status: 'disconnected',
            disconnectedReason: 'login-required',
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
        });

        // Act
        await solid.reconnect({ force: true, onError });

        // Assert
        expect(onError).toHaveBeenCalled();
        expect(pullRedirectRoute()).toBeNull();
        expect(solid.authFailed()).toBe(true);
    });

    it('skips authenticator.restore() and treats missing stored session as none when previousSession exists', async () => {
        // Arrange
        const restore = vi.fn().mockRejectedValue(new Error('details missing from database'));
        const login = vi.fn().mockResolvedValue(undefined);
        const authenticator = new FakeAuthenticator({
            storedSession: false,
            restore,
            login,
        });

        authenticator.name = 'default';
        registerAuthenticator('default', authenticator);
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(shallowProfile);

        solid.setState({
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
        });
        Errors.booted.resolve();

        // Act
        await solid.launch();

        // Assert
        expect(restore).not.toHaveBeenCalled();
        expect(login).not.toHaveBeenCalled();
        expect(solid.disconnectedReason).toBe('session-expired');
    });

    it('strips OIDC query parameters from the URL on error redirects even when dismissRedirect is a no-op', async () => {
        // Arrange
        const authenticator = new FakeAuthenticator();

        authenticator.name = 'default';
        registerAuthenticator('default', authenticator);

        solid.setState({
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
            pendingLogin: { authenticator: 'default', loginUrl: webId, kind: 'login' },
        });
        history.replaceState(null, '', '/?state=abc&error=access_denied&error_description=nope&keep=1#top');
        Errors.booted.resolve();

        // Act
        await solid.launch();

        // Assert
        expect(globalThis.location.search).toBe('?keep=1');
        expect(globalThis.location.hash).toBe('#top');
        expect(solid.sessionState).toEqual({
            status: 'disconnected',
            reason: 'login-required',
            user: fullProfile,
            error: null,
        });
    });

    it('reconnects after started-offline even when autoReconnect is false', async () => {
        // Arrange
        let online = false;
        const restore = vi.fn().mockResolvedValue({ webId, fetch: vi.fn() });
        const authenticator = new FakeAuthenticator({ restore, storedSession: true });

        authenticator.name = 'default';
        registerAuthenticator('default', authenticator);
        vi.spyOn(solid as unknown as { isOnline: () => boolean }, 'isOnline').mockImplementation(() => online);
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(fullProfile);

        solid.setState({
            autoReconnect: false,
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
        });
        Errors.booted.resolve();

        // Act - Boot offline
        await solid.launch();

        // Assert - Boot offline
        expect(solid.disconnectedReason).toBe('started-offline');
        expect(restore).not.toHaveBeenCalled();

        // Act - Back online and explicit reconnect
        online = true;
        await solid.reconnect({ force: true });

        // Assert - Reconnected despite autoReconnect: false
        expect(restore).toHaveBeenCalledOnce();
        expect(solid.status).toBe('connected');
    });

    it('falls back to login when reconnecting after started-offline without a stored session', async () => {
        // Arrange
        let online = false;
        const login = vi.fn().mockResolvedValue(undefined);
        const authenticator = new FakeAuthenticator({ login, storedSession: false });

        authenticator.name = 'default';
        registerAuthenticator('default', authenticator);
        vi.spyOn(solid as unknown as { isOnline: () => boolean }, 'isOnline').mockImplementation(() => online);
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(shallowProfile);

        solid.setState({
            autoReconnect: false,
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
        });
        Errors.booted.resolve();

        // Act - Boot offline
        await solid.launch();

        // Assert - Boot offline
        expect(solid.disconnectedReason).toBe('started-offline');

        // Act - Back online and explicit reconnect falls through to login()
        online = true;
        await solid.reconnect({ force: true });

        // Assert
        expect(login).toHaveBeenCalledOnce();
        expect(solid.loginOngoing).toBe(false);
    });

    it('does not loop startupAutoLogin when returning via Back after an unanswered first login', async () => {
        // Arrange
        const login = vi.spyOn(solid, 'login').mockResolvedValue(true);

        solid.setState({
            pendingLogin: { authenticator: 'default', loginUrl: 'https://alice.example', kind: 'login' },
        });
        history.replaceState(null, '', '/?loginWith=https://alice.example');
        Errors.booted.resolve();

        // Act
        await solid.launch();

        // Assert
        expect(login).not.toHaveBeenCalled();
        expect(solid.sessionState).toEqual({
            status: 'loggedOut',
            error: { kind: 'unanswered', loginUrl: 'https://alice.example' },
        });
    });

    it('strips OIDC query parameters when handleRedirect throws or returns null', async () => {
        // Arrange - Throws
        const throwingAuth = new FakeAuthenticator({
            handleRedirect: async () => {
                throw new Error('Token exchange failed');
            },
        });

        throwingAuth.name = 'default';
        registerAuthenticator('default', throwingAuth);

        solid.setState({
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
            pendingLogin: { authenticator: 'default', loginUrl: webId, kind: 'login' },
        });
        history.replaceState(null, '', '/?code=123&state=abc&keep=1#top');
        Errors.booted.resolve();

        // Act - Throws
        await solid.launch();

        // Assert - Throws
        expect(globalThis.location.search).toBe('?keep=1');
        expect(globalThis.location.hash).toBe('#top');
        expect(solid.disconnectedReason).toBe('provider-unreachable');

        // Arrange - Returns null
        const solid2 = new SolidService();
        const nullAuth = new FakeAuthenticator({ handleRedirect: async () => null });

        nullAuth.name = 'default';
        registerAuthenticator('default', nullAuth);
        solid2.setState({
            autoReconnect: false,
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
            pendingLogin: { authenticator: 'default', loginUrl: webId, kind: 'login' },
        });
        history.replaceState(null, '', '/?code=456&state=def&keep=2');

        // Act - Returns null
        await solid2.launch();

        // Assert - Returns null
        expect(globalThis.location.search).toBe('?keep=2');
        expect(solid2.disconnectedReason).toBe('login-required');
    });

    it('restores the session in the background without waiting for local-first apps to mount', async () => {
        // Arrange
        const identity = new PromisedValue<{ webId: string; fetch: typeof fetch }>();
        const restore = vi.fn(() => identity);
        const login = vi.fn();
        const ready = mockLocalFirstApp();

        setupPreviousSession({ restore, login, storedSession: true });

        // Act - Boot
        await solid.launch();

        // Assert - Boot
        expect(restore).not.toHaveBeenCalled();
        expect(solid.loginOngoing).toBe(true);
        expect(solid.user).toEqual(fullProfile);

        // Act - Ready
        ready.resolve();

        const reconnected = solid.reconnect({ force: true });

        // Assert - Ready
        expect(App.isMounted()).toBe(false);
        await vi.waitFor(() => expect(restore).toHaveBeenCalledOnce());
        expect(solid.isLoggedIn()).toBe(false);

        // Act - Restore
        identity.resolve({ webId, fetch: vi.fn() });
        await Promise.all([reconnected, solid.sessionRestored]);

        // Assert - Restore
        expect(solid.status).toBe('connected');
        expect(solid.loginOngoing).toBe(false);
        expect(restore).toHaveBeenCalledOnce();
        expect(login).not.toHaveBeenCalled();
    });

    it('waits for users to reconnect when the session has expired', async () => {
        // Arrange
        const login = vi.fn().mockResolvedValue(undefined);

        mockLocalFirstApp().resolve();
        setupPreviousSession({ restore: async () => null, login, storedSession: true });

        // Act - Boot
        await solid.launch();
        await solid.sessionRestored;

        // Assert - Boot
        expect(login).not.toHaveBeenCalled();
        expect(solid.loginOngoing).toBe(false);
        expect(solid.sessionState).toEqual({
            status: 'disconnected',
            reason: 'session-expired',
            user: fullProfile,
            error: null,
        });

        // Act - Reconnect
        await solid.reconnect();

        // Assert - Reconnect
        expect(login).toHaveBeenCalledOnce();
    });

    it('logs in once when users reconnect during a startup restore that expires', async () => {
        // Arrange
        const identity = new PromisedValue<null>();
        const login = vi.fn().mockResolvedValue(undefined);

        mockLocalFirstApp().resolve();
        setupPreviousSession({ restore: () => identity, login, storedSession: true });

        await solid.launch();

        // Act
        const reconnections = [solid.reconnect({ force: true }), solid.reconnect({ force: true }), solid.reconnect()];

        identity.resolve(null);
        await Promise.all(reconnections);

        // Assert
        expect(login).toHaveBeenCalledOnce();
    });

    it('forgets redirect routes when the profile cannot be loaded', async () => {
        // Arrange
        const authenticator = setupPreviousSession({
            handleRedirect: async () => ({ webId, fetch: vi.fn() }),
            restore: async () => ({ webId, fetch: vi.fn() }),
            storedSession: true,
        });

        rememberRedirectRoute({ path: '/posts/old' });
        history.replaceState(null, '', '/?state=abc&code=123');
        vi.mocked(fetchLoginUserProfile).mockRejectedValueOnce(new NetworkRequestFailed(webId));

        // Act - Return from provider
        await solid.launch();

        // Assert - Return from provider
        expect(solid.disconnectedReason).toBe('pod-unreachable');

        // Arrange - Reload
        const reloadedSolid = new SolidService();

        registerAuthenticator('default', authenticator);
        mockLocalFirstApp().resolve();
        history.replaceState(null, '', '/posts/current');

        // Act - Reload
        await reloadedSolid.launch();
        await reloadedSolid.sessionRestored;

        // Assert - Reload
        expect(reloadedSolid.status).toBe('connected');
        expect(pullRedirectRoute()).toBeNull();
    });

    it('does not log out during a background restore', async () => {
        // Arrange
        const identity = new PromisedValue<{ webId: string; fetch: typeof fetch }>();

        mockLocalFirstApp().resolve();
        setupPreviousSession({ restore: () => identity, storedSession: true });
        await solid.launch();

        // Act
        const loggingOut = solid.logout(true);

        // Assert
        await expect(loggingOut).rejects.toThrow();
        expect(solid.wasLoggedIn()).toBe(true);

        // Act - Restore
        identity.resolve({ webId, fetch: vi.fn() });
        await solid.sessionRestored;

        // Assert - Restore
        expect(solid.status).toBe('connected');
    });

    it('settles the session restoration when booting fails', async () => {
        // Arrange
        vi.spyOn(solid as unknown as { prepareEngines: () => void }, 'prepareEngines').mockImplementation(() => {
            throw new Error('Failed preparing engines');
        });
        Errors.booted.resolve();

        // Act
        const booting = solid.launch();

        // Assert
        await expect(booting).rejects.toThrow();
        expect(solid.sessionRestored.isResolved()).toBe(true);
    });

    it('disconnects when the session ends whilst connected', async () => {
        // Arrange
        const authenticator = setupPreviousSession({
            restore: async () => ({ webId, fetch: vi.fn() }),
            storedSession: true,
        });

        await solid.launch();

        expect(solid.status).toBe('connected');

        // Act
        await authenticator.triggerSessionEnded();

        // Assert
        expect(solid.sessionState).toEqual({
            status: 'disconnected',
            reason: 'session-expired',
            user: fullProfile,
            error: null,
        });
    });

    it('reports failed authentication only when disconnected or logged out with an error', () => {
        // Arrange
        const states = [
            { status: 'unknown', sessionError: null, failed: false },
            { status: 'connecting', sessionError: null, failed: false },
            { status: 'loggedOut', sessionError: null, failed: false },
            { status: 'loggedOut', sessionError: { kind: 'unanswered' }, failed: true },
            { status: 'disconnected', sessionError: null, failed: true },
        ] as const;

        for (const { status, sessionError, failed } of states) {
            // Act
            solid.setState({ status, sessionError });

            // Assert
            expect(solid.authFailed(), status).toBe(failed);
        }
    });

    function mockLocalFirstApp(): PromisedValue<void> {
        const ready = new PromisedValue<void>();

        vi.spyOn(App.requireInstance(), 'plugin').mockReturnValue({ install: vi.fn() });
        vi.spyOn(App.requireInstance(), 'ready', 'get').mockReturnValue(ready);

        return ready;
    }

    function setupPreviousSession(options: FakeAuthenticatorOptions): FakeAuthenticator {
        const authenticator = new FakeAuthenticator(options);

        authenticator.name = 'default';
        registerAuthenticator('default', authenticator);
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(fullProfile);

        solid.setState({ previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' } });
        Errors.booted.resolve();

        return authenticator;
    }
});
