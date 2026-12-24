import { App, Cache, Errors, Events, UI, appNamespace } from '@aerogel/core';
import { registerAuthenticator, registerAuthenticators } from '@aerogel/plugin-solid/auth';
import type Authenticator from '@aerogel/plugin-solid/auth/Authenticator';
import FakeAuthenticator from '@aerogel/plugin-solid/auth/authenticators/FakeAuthenticator';
import { fullProfile, shallowProfile, webId } from '@aerogel/plugin-solid/services/testing/fixtures/profiles';
import { SolidDocumentPermissions, fetchLoginUserProfile } from '@noeldemartin/solid-utils';
import type { CompleteSolidUserProfile, SolidUserProfile } from '@noeldemartin/solid-utils';
import { DAY_MILLISECONDS, PromisedValue, Storage, after } from '@noeldemartin/utils';
import { Container, SolidEngine, TypeIndex } from 'soukai-bis';
import type { ModelWithUrl } from 'soukai-bis';
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vite-plus/test';

import { SolidService } from './Solid';

vi.mock('@noeldemartin/solid-utils', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    fetchLoginUserProfile: vi.fn(),
}));

describe('Solid', () => {
    let solid: SolidService;

    beforeEach(() => {
        solid = new SolidService();

        history.replaceState(null, '', '/');
        registerAuthenticator('default', new FakeAuthenticator());
    });

    it('refetches cached shallow profiles for full reads', async () => {
        // Arrange
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(fullProfile);

        solid.setState({ profiles: { [webId]: shallowProfile } });

        // Act
        const cachedProfile = await solid.getUserProfile(webId, { shallow: true });
        const profile = await solid.getUserProfile(webId);

        // Assert
        expect(cachedProfile).toEqual(shallowProfile);
        expect(profile).toEqual(fullProfile);
        expect(fetchLoginUserProfile).toHaveBeenCalledTimes(1);
        expect(fetchLoginUserProfile).toHaveBeenCalledWith(webId, expect.objectContaining({ shallow: false }));
        expect(solid.profiles[webId]).toEqual(fullProfile);
    });

    it('uses cached full profiles for shallow reads', async () => {
        // Arrange
        solid.setState({ profiles: { [webId]: fullProfile } });

        // Act
        const profile = await solid.getUserProfile(webId, { shallow: true });

        // Assert
        expect(profile).toEqual(fullProfile);
        expect(fetchLoginUserProfile).not.toHaveBeenCalled();
    });

    it('reads profiles with the given fetch', async () => {
        // Arrange
        const authenticatedFetch = vi.fn();

        vi.mocked(fetchLoginUserProfile).mockResolvedValue(fullProfile);

        // Act
        const profile = await solid.requireUserProfile(webId, { fetch: authenticatedFetch });

        // Assert
        expect(profile).toEqual(fullProfile);
        expect(fetchLoginUserProfile).toHaveBeenCalledWith(webId, expect.objectContaining({ fetch: authenticatedFetch })); // prettier-ignore
        expect(solid.staleProfiles).toEqual([]);
    });

    it('marks profiles read without authentication as stale', async () => {
        // Arrange
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(fullProfile);

        // Act
        await solid.requireUserProfile(webId);

        // Assert
        expect(solid.staleProfiles).toEqual([webId]);
    });

    it('caches profiles', async () => {
        // Arrange
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(shallowProfile);

        // Act
        await solid.getUserProfile(webId, { shallow: true });
        await after();

        // Assert
        const cachedEntry = await Cache.getEntry<SolidUserProfile>(`solid:profile:${webId}`);

        expect(cachedEntry?.value).toEqual(shallowProfile);
        expect(cachedEntry?.expiresAt).toBeInstanceOf(Date);
        expect(Storage.get<object>(`${appNamespace()}:solid`) ?? {}).not.toHaveProperty('profiles');
    });

    it('reads profiles from the cache', async () => {
        // Arrange
        await Cache.set(`solid:profile:${webId}`, fullProfile);

        // Act
        const profile = await solid.getUserProfile(webId);

        // Assert
        expect(profile).toEqual(fullProfile);
        expect(solid.profiles[webId]).toEqual(fullProfile);
        expect(fetchLoginUserProfile).not.toHaveBeenCalled();
    });

    it('refreshes stale profiles from the cache', async () => {
        // Arrange
        const updatedProfile = { ...fullProfile, name: 'Alicia' };

        vi.useFakeTimers({ toFake: ['Date'] });
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(updatedProfile);

        await Cache.set(`solid:profile:${webId}`, fullProfile);
        vi.advanceTimersByTime(DAY_MILLISECONDS);

        // Act
        const profile = await solid.getUserProfile(webId);

        // Assert
        expect(profile).toEqual(updatedProfile);
        expect(solid.profiles[webId]).toEqual(updatedProfile);
    });

    it('uses stale profiles from the cache when they cannot be refreshed', async () => {
        // Arrange
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.mocked(fetchLoginUserProfile).mockRejectedValue(new Error('Offline'));

        await Cache.set(`solid:profile:${webId}`, fullProfile);
        vi.advanceTimersByTime(DAY_MILLISECONDS);

        // Act
        const profile = await solid.requireUserProfile(webId);

        // Assert
        expect(profile).toEqual(fullProfile);
        expect(solid.profiles[webId]).toEqual(fullProfile);
    });

    it('refreshes cached user profiles', async () => {
        // Arrange
        const updatedProfile = { ...fullProfile, name: 'Alicia' };

        vi.mocked(fetchLoginUserProfile).mockResolvedValue(updatedProfile);

        await Cache.set(`solid:profile:${webId}`, fullProfile);

        solid.setState({
            status: 'connected',
            profiles: { [webId]: fullProfile },
            session: { user: fullProfile, loginUrl: webId, authenticator: new FakeAuthenticator() },
        });

        // Act
        await solid.refreshUserProfile();

        // Assert
        expect(fetchLoginUserProfile).toHaveBeenCalledTimes(1);
        expect(solid.user).toEqual(updatedProfile);
        expect(solid.profiles[webId]).toEqual(updatedProfile);
    });

    it('emits before-logout while logged in and forgets stored session', async () => {
        // Arrange
        const logout = vi.fn();
        const forgetStoredSession = vi.fn();
        const loggedInDuringEvent = vi.fn();
        const authenticator = new FakeAuthenticator({ logout, forgetStoredSession });

        authenticator.name = 'inrupt';
        registerAuthenticators({ inrupt: authenticator });

        vi.spyOn(App.requireInstance(), 'plugin').mockReturnValue(null);
        vi.spyOn(App.requireInstance(), 'reload').mockResolvedValue(undefined);
        vi.spyOn(UI.requireInstance(), 'loading').mockImplementation(((_: unknown, operation: () => unknown) =>
            operation()) as typeof UI.loading);

        solid.setState({
            status: 'connected',
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'inrupt' },
            session: { user: fullProfile, loginUrl: webId, authenticator },
        });

        Events.once('auth:before-logout', () => loggedInDuringEvent(solid.isLoggedIn()));

        // Act
        await solid.logout(true);

        // Assert
        expect(loggedInDuringEvent).toHaveBeenCalledWith(true);
        expect(logout).toHaveBeenCalledOnce();
        expect(forgetStoredSession).toHaveBeenCalledOnce();
        expect(solid.sessionState).toEqual({ status: 'loggedOut', error: null });
        expect(solid.previousSession).toBeNull();
        expect(solid.pendingLogin).toBeNull();
    });

    it('forgets stored session when logging out while disconnected', async () => {
        // Arrange
        const logout = vi.fn();
        const authenticator = new FakeAuthenticator({ logout, storedSession: true });

        authenticator.name = 'inrupt';
        registerAuthenticators({ inrupt: authenticator });

        vi.spyOn(App.requireInstance(), 'plugin').mockReturnValue(null);
        vi.spyOn(App.requireInstance(), 'reload').mockResolvedValue(undefined);
        vi.spyOn(UI.requireInstance(), 'loading').mockImplementation(((_: unknown, operation: () => unknown) =>
            operation()) as typeof UI.loading);

        solid.setState({
            status: 'disconnected',
            disconnectedReason: 'login-required',
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'inrupt' },
        });

        // Act
        await solid.logout(true);

        // Assert
        expect(logout).not.toHaveBeenCalled();
        expect(authenticator.forgottenCount).toBe(1);
        expect(solid.sessionState).toEqual({ status: 'loggedOut', error: null });
    });

    it('remembers profiles', () => {
        // Arrange
        const profile = { ...fullProfile, publicTypeIndexUrls: ['https://alice.example/settings/publicTypeIndex'] };

        solid.setState({ profiles: { [webId]: fullProfile }, staleProfiles: [webId] });

        // Act
        solid.rememberProfile(profile);

        // Assert
        expect(solid.profiles[webId]).toEqual(profile);
        expect(solid.staleProfiles).toEqual([]);
    });

    it('infers required profile types', () => {
        expectTypeOf(() => solid.requireUserProfile(webId)).returns.resolves.toEqualTypeOf<CompleteSolidUserProfile>();
        expectTypeOf(() => solid.requireUserProfile(webId, { shallow: false })).returns.resolves.toEqualTypeOf<CompleteSolidUserProfile>(); // prettier-ignore
        expectTypeOf(() => solid.requireUserProfile(webId, { shallow: true })).returns.resolves.toEqualTypeOf<SolidUserProfile>(); // prettier-ignore
        expectTypeOf(() => solid.requireUserProfile(webId, { shallow: Math.random() > 0.5 })).returns.resolves.toEqualTypeOf<SolidUserProfile>(); // prettier-ignore
    });

    it('creates missing public type indexes', async () => {
        // Arrange
        const user = { ...fullProfile };
        const typeIndex = new TypeIndex(
            { url: 'https://alice.example/settings/publicTypeIndex' },
            { exists: true },
        ) as ModelWithUrl<TypeIndex>;
        const createPublic = vi.spyOn(TypeIndex, 'createPublic').mockResolvedValue(typeIndex);
        const createPrivate = vi.spyOn(TypeIndex, 'createPrivate');

        solid.setState({ status: 'connected', session: { user, loginUrl: webId, authenticator: {} as Authenticator } });
        solid.clearTypeIndexesCache();

        // Act
        const createdTypeIndex = await solid.findOrCreatePublicTypeIndex();
        const foundTypeIndex = await solid.findOrCreatePublicTypeIndex();

        // Assert
        expect(createdTypeIndex).toBe(typeIndex);
        expect(foundTypeIndex).toBe(typeIndex);
        expect(createPublic).toHaveBeenCalledOnce();
        expect(createPrivate).not.toHaveBeenCalled();
        expect(solid.profiles[webId]?.publicTypeIndexUrls).toEqual([typeIndex.url]);
        expect(solid.profiles[webId]?.privateTypeIndexUrls).toEqual(fullProfile.privateTypeIndexUrls);
        await vi.waitFor(async () =>
            expect(await Cache.get(`solid:profile:${webId}`)).toMatchObject({ publicTypeIndexUrls: [typeIndex.url] }),
        );
    });

    it('finds registered containers in all type indexes', async () => {
        // Arrange
        const { publicTypeIndex, privateTypeIndex, publicContainer, privateContainer } = setupRegisteredModels();
        const duplicatedContainer = new Container({ url: publicContainer.url }) as ModelWithUrl<Container>;

        vi.spyOn(publicTypeIndex, 'findContainers').mockResolvedValue([publicContainer]);
        vi.spyOn(privateTypeIndex, 'findContainers').mockResolvedValue([privateContainer, duplicatedContainer]);

        // Act
        const containers = await solid.findRegisteredContainers(Container);

        // Assert
        expect(containers).toEqual([publicContainer, privateContainer]);
    });

    it.each(['public', 'private'] as const)('finds registered containers in %s type indexes', async (registration) => {
        // Arrange
        const { publicTypeIndex, privateTypeIndex, publicContainer, privateContainer } = setupRegisteredModels();
        const publicFindContainers = vi.spyOn(publicTypeIndex, 'findContainers').mockResolvedValue([publicContainer]); // prettier-ignore
        const privateFindContainers = vi.spyOn(privateTypeIndex, 'findContainers').mockResolvedValue([privateContainer]); // prettier-ignore

        // Act
        const containers = await solid.findRegisteredContainers(Container, {
            registration,
            containerModelClass: Container,
        });

        // Assert
        if (registration === 'public') {
            expect(containers).toEqual([publicContainer]);
            expect(publicFindContainers).toHaveBeenCalledWith(Container, Container);
            expect(privateFindContainers).not.toHaveBeenCalled();
        } else {
            expect(containers).toEqual([privateContainer]);
            expect(privateFindContainers).toHaveBeenCalledWith(Container, Container);
            expect(publicFindContainers).not.toHaveBeenCalled();
        }
    });

    it('finds registered instances', async () => {
        // Arrange
        const { publicTypeIndex, privateTypeIndex, publicContainer, privateContainer } = setupRegisteredModels();

        vi.spyOn(publicTypeIndex, 'findInstances').mockResolvedValue([publicContainer]);
        vi.spyOn(privateTypeIndex, 'findInstances').mockResolvedValue([privateContainer]);

        // Act
        const instances = await solid.findRegisteredInstances(Container);
        const privateInstances = await solid.findRegisteredInstances(Container, { registration: 'private' });

        // Assert
        expect(instances).toEqual([publicContainer, privateContainer]);
        expect(privateInstances).toEqual([privateContainer]);
    });

    it.each(['public', 'private'] as const)('creates %s containers', async (visibility) => {
        // Arrange
        const containerUrl = 'https://alice.example/tasks/';
        const publicTypeIndex = new TypeIndex({ url: 'https://alice.example/settings/publicTypeIndex' });
        const privateTypeIndex = new TypeIndex({ url: 'https://alice.example/settings/privateTypeIndex' });
        const updatePublicPermissions = vi.spyOn(Container.prototype, 'updatePublicPermissions').mockResolvedValue();
        const register = vi.spyOn(Container.prototype, 'register').mockResolvedValue();

        vi.spyOn(Container, 'find').mockResolvedValue(null);
        vi.spyOn(Container.prototype, 'save').mockImplementation(async function (this: ModelWithUrl<Container>) {
            return this;
        });
        vi.spyOn(solid, 'requireAuthenticator').mockReturnValue({
            engine: new SolidEngine({ fetch: vi.fn() }),
        } as unknown as Authenticator);
        vi.spyOn(solid, 'findOrCreatePublicTypeIndex').mockResolvedValue(publicTypeIndex as ModelWithUrl<TypeIndex>);
        vi.spyOn(solid, 'findOrCreatePrivateTypeIndex').mockResolvedValue(privateTypeIndex as ModelWithUrl<TypeIndex>);

        // Act
        const container =
            visibility === 'public'
                ? await solid.createPublicContainer({ url: containerUrl, register: Container })
                : await solid.createPrivateContainer({ url: containerUrl, register: Container });

        // Assert
        expect(container.url).toEqual(containerUrl);
        expect(register).toHaveBeenCalledWith(visibility === 'public' ? publicTypeIndex : privateTypeIndex, Container);

        if (visibility === 'public') {
            expect(updatePublicPermissions).toHaveBeenCalledWith([SolidDocumentPermissions.Read]);
        } else {
            expect(updatePublicPermissions).not.toHaveBeenCalled();
        }
    });

    it('auto-logs in on boot when loginWith query parameter is present', async () => {
        // Arrange
        const login = vi.spyOn(solid, 'login').mockResolvedValue(true);

        Errors.booted.resolve();
        history.replaceState(null, '', '/?loginWith=https://alice.example&authenticator=inrupt');

        // Act
        await solid.launch();

        // Assert
        expect(solid.preferredAuthenticator).toBe('inrupt');
        expect(login).toHaveBeenCalledWith('https://alice.example', expect.objectContaining({ onError: expect.any(Function) })); // prettier-ignore
    });

    it('does not auto-log in on boot when loginWith query parameter is absent or empty', async () => {
        // Arrange
        const login = vi.spyOn(solid, 'login').mockResolvedValue(true);

        Errors.booted.resolve();
        history.replaceState(null, '', '/?loginWith=');

        // Act
        await solid.launch();

        // Assert
        expect(login).not.toHaveBeenCalled();
    });

    it('does not auto-log in on boot when a previous session exists', async () => {
        // Arrange
        const authenticator = new FakeAuthenticator();
        const login = vi.spyOn(solid, 'login').mockResolvedValue(true);

        registerAuthenticator('default', authenticator);
        Errors.booted.resolve();
        history.replaceState(null, '', '/?loginWith=https://alice.example');
        solid.setState({
            autoReconnect: false,
            previousSession: { profile: fullProfile, loginUrl: webId, authenticator: 'default' },
        });

        // Act
        await solid.launch();

        // Assert
        expect(login).not.toHaveBeenCalled();
        expect(solid.sessionState).toEqual({
            status: 'disconnected',
            reason: 'login-required',
            user: fullProfile,
            error: null,
        });
    });

    it('reports auto-login errors after app mount', async () => {
        // Arrange
        const error = new Error('Login failed');
        const report = vi.spyOn(Errors.requireInstance(), 'report').mockResolvedValue();
        const mounted = new PromisedValue<void>();
        const authenticator = new FakeAuthenticator();

        vi.spyOn(authenticator, 'login').mockRejectedValue(error);
        vi.mocked(fetchLoginUserProfile).mockResolvedValue(shallowProfile);
        vi.spyOn(App.requireInstance(), 'isMounted').mockReturnValue(false);
        vi.spyOn(App.requireInstance(), 'mounted', 'get').mockReturnValue(mounted);

        registerAuthenticator('default', authenticator);
        Errors.booted.resolve();
        history.replaceState(null, '', '/?loginWith=https://alice.example');

        // Act
        await solid.launch();

        // Assert
        expect(solid.sessionState).toEqual({ status: 'loggedOut', error: { kind: 'failed', error } });
        expect(report).not.toHaveBeenCalled();

        // Act - Mount
        mounted.resolve();
        await mounted;

        // Assert - Mount
        expect(report).toHaveBeenCalledWith(error);
    });

    function setupRegisteredModels() {
        const publicTypeIndex = new TypeIndex({
            url: 'https://alice.example/settings/publicTypeIndex',
        }) as ModelWithUrl<TypeIndex>;
        const privateTypeIndex = new TypeIndex({
            url: 'https://alice.example/settings/privateTypeIndex',
        }) as ModelWithUrl<TypeIndex>;
        const publicContainer = new Container({ url: 'https://alice.example/public/' }) as ModelWithUrl<Container>;
        const privateContainer = new Container({ url: 'https://alice.example/private/' }) as ModelWithUrl<Container>;

        vi.spyOn(solid, 'findPublicTypeIndexes').mockResolvedValue([publicTypeIndex]);
        vi.spyOn(solid, 'findPrivateTypeIndexes').mockResolvedValue([privateTypeIndex]);

        return { publicTypeIndex, privateTypeIndex, publicContainer, privateContainer };
    }
});
