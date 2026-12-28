import {
    App,
    Cache,
    Errors,
    Events,
    NetworkCache,
    Storage,
    UI,
    discardRedirectRoute,
    rememberRedirectRoute,
    translateWithDefault,
} from '@aerogel/core';
import type { ErrorSource } from '@aerogel/core';
import { getAuthenticator } from '@aerogel/plugin-solid/auth';
import type { AuthenticatorName } from '@aerogel/plugin-solid/auth';
import type AccountBackend from '@aerogel/plugin-solid/auth/AccountBackend';
import type Authenticator from '@aerogel/plugin-solid/auth/Authenticator';
import type { AuthSession, AuthenticatedIdentity } from '@aerogel/plugin-solid/auth/Authenticator';
import { isRefusedByPod } from '@aerogel/plugin-solid/auth/session/podErrors';
import {
    classifyProviderError,
    clearProviderParamsFromLocation,
    getProviderError,
    isReturningFromProvider,
} from '@aerogel/plugin-solid/auth/session/redirect';
import type { SolidDisconnectedReason, SolidSessionError, SolidSessionState } from '@aerogel/plugin-solid/auth/state';
import ProfileEditModal from '@aerogel/plugin-solid/components/ProfileEditModal.vue';
import { ContainerAlreadyInUse } from '@aerogel/plugin-solid/errors';
import AuthenticationCancelledError from '@aerogel/plugin-solid/errors/AuthenticationCancelledError';
import { fileResponse } from '@aerogel/plugin-solid/utils/files';
import { updateSolidProfile } from '@aerogel/plugin-solid/utils/profile';
import type { ProfileUpdates } from '@aerogel/plugin-solid/utils/profile';
import { SolidDocumentPermissions, fetchLoginUserProfile } from '@noeldemartin/solid-utils';
import type { CompleteSolidUserProfile, Fetch, SolidStore, SolidUserProfile } from '@noeldemartin/solid-utils';
import {
    DAY_MILLISECONDS,
    PromisedValue,
    WEEK_MILLISECONDS,
    after,
    arrayFilter,
    arrayUnique,
    arrayWithout,
    asyncMemo,
    facade,
    fail,
    getLocationQueryParameter,
    hasLocationQueryParameter,
    isDevelopment,
    objectWithout,
    parseBoolean,
    required,
    resetAsyncMemo,
    setAsyncMemo,
    silenced,
    tap,
    urlRoot,
} from '@noeldemartin/utils';
import type { NullablePartial } from '@noeldemartin/utils';
import {
    Container,
    DocumentNotFoundError,
    SolidEngine,
    TypeIndex,
    getLocalEngine,
    getRemoteEngine,
    isLocalUrl,
    remote,
    setEngine,
    setRemoteEngine,
} from 'soukai-bis';
import type {
    ContainerConstructor,
    Model,
    ModelConstructor,
    ModelWithUrl,
    RemoteEngine,
    SolidEngineConfig,
    TypeIndexRegistration,
} from 'soukai-bis';
import { toRaw } from 'vue';

import Service, { DEFAULT_STATE } from './Solid.state';

const PROFILE_MAX_AGE = DAY_MILLISECONDS;
const PROFILE_RETENTION = WEEK_MILLISECONDS;

type RestoreOutcome =
    | { kind: 'none' }
    | { kind: 'unanswered'; loginUrl?: string }
    | { kind: 'expired' }
    | { kind: 'cancelled' }
    | { kind: 'provider-error'; error: ErrorSource };

export type LoginOptions = NullablePartial<{
    authenticator: AuthenticatorName;
    onError(error: ErrorSource): unknown;
    fallbackUrl: string;
    loading: boolean;
    skipProfile?: boolean;
    clientId?: string;
    tokenType?: 'DPoP' | 'Bearer';
    askForCredentials?: boolean;
    redirectUrl?: string;
    extra?: Record<string, unknown>;
}>;

export type UserProfileOptions = NullablePartial<{
    required: boolean;
    markStale: boolean;
    fetch: Fetch;
    shallow: boolean;
}>;

export type ShallowUserProfileOptions = Omit<UserProfileOptions, 'shallow'> & { shallow: true };
export type CompleteUserProfileOptions = Omit<UserProfileOptions, 'shallow'> & { shallow?: false | null };
export type RequiredUserProfileOptions = { required: true };

export type ReconnectOptions = Omit<LoginOptions, 'authenticator'> & {
    force?: boolean;
};

export interface ReadFileOptions {
    cache?: boolean;
}

export interface SolidFileEventPayload {
    url: string;
}

export interface AccountMismatchEventPayload {
    webId: string;
    expectedWebId: string;
}

export interface CreateContainerOptions {
    url: string;
    name?: string;
    register?: ModelConstructor;
    reuseExisting?: boolean;
}

export interface FindRegisteredInstancesOptions {
    registration?: TypeIndexRegistration;
}

export interface FindRegisteredContainersOptions<
    T extends Container = Container,
> extends FindRegisteredInstancesOptions {
    containerModelClass?: ContainerConstructor<T>;
}

export class SolidService extends Service {
    public backend: AccountBackend | null = null;
    public rateLimitsRetries: SolidEngineConfig['rateLimitsRetries'];
    public rateLimitsMaxDelays: SolidEngineConfig['rateLimitsMaxDelays'];
    public readonly sessionRestored = new PromisedValue<void>();

    private _engine?: RemoteEngine;
    private listenedAuthenticators = new WeakSet<Authenticator>();
    private reconnectingPromise: Promise<void> | null = null;
    private lastIdentity: {
        authenticator: Authenticator;
        identity: AuthenticatedIdentity;
        loginUrl: string;
    } | null = null;

    public isLoggedIn(): this is {
        status: 'connected';
        session: AuthSession;
        user: CompleteSolidUserProfile;
        authenticator: Authenticator;
    } {
        return this.status === 'connected' && !!this.session;
    }

    public authFailed(): boolean {
        return this.status === 'disconnected' || (this.status === 'loggedOut' && this.sessionError !== null);
    }

    public wasLoggedIn(): this is { user: CompleteSolidUserProfile } {
        return !!this.previousSession;
    }

    public hasLoggedIn(): this is { user: CompleteSolidUserProfile } {
        return !!(this.session || this.previousSession);
    }

    public requireAuthenticator(): Authenticator {
        return this.authenticator ?? fail('Could not get authenticator');
    }

    public requireEngine(): RemoteEngine {
        return (this._engine ??=
            this.backend?.engine ??
            new SolidEngine({
                fetch: (...args: [RequestInfo]) => this.fetch(...args),
                rateLimitsRetries: this.rateLimitsRetries,
                rateLimitsMaxDelays: this.rateLimitsMaxDelays,
            }));
    }

    public requireUser(): CompleteSolidUserProfile {
        if (!this.user || this.user.shallow) {
            throw new Error('Could not get user profile (are you logged in?)');
        }

        return this.user;
    }

    public requireUserProfile(url: string, options: Omit<ShallowUserProfileOptions, 'required'>): Promise<SolidUserProfile>; // oxfmt-ignore
    public requireUserProfile(url: string, options?: Omit<CompleteUserProfileOptions, 'required'>): Promise<CompleteSolidUserProfile>; // oxfmt-ignore
    public requireUserProfile(url: string, options?: Omit<UserProfileOptions, 'required'>): Promise<SolidUserProfile>;

    public requireUserProfile(
        url: string,
        options: Omit<UserProfileOptions, 'required'> = {},
    ): Promise<SolidUserProfile> {
        return this.getUserProfile(url, { ...options, required: true });
    }

    public async getUserProfile(url: string, options: ShallowUserProfileOptions & RequiredUserProfileOptions): Promise<SolidUserProfile>; // oxfmt-ignore
    public async getUserProfile(url: string, options: CompleteUserProfileOptions & RequiredUserProfileOptions): Promise<CompleteSolidUserProfile>; // oxfmt-ignore
    public async getUserProfile(url: string, options: UserProfileOptions & RequiredUserProfileOptions): Promise<SolidUserProfile>; // oxfmt-ignore
    public async getUserProfile(url: string, options: ShallowUserProfileOptions): Promise<SolidUserProfile | null>; // oxfmt-ignore
    public async getUserProfile(
        url: string,
        options?: CompleteUserProfileOptions,
    ): Promise<CompleteSolidUserProfile | null>;
    public async getUserProfile(url: string, options?: UserProfileOptions): Promise<SolidUserProfile | null>;

    public async getUserProfile(url: string, options: UserProfileOptions = {}): Promise<SolidUserProfile | null> {
        const shallow = options.shallow ?? false;
        const authenticatedFetch = options.fetch ?? this.authenticator?.getAuthenticatedFetch();
        const markStale = options.markStale ?? !authenticatedFetch;
        const memoryProfile = this.profiles[url];
        const cached = memoryProfile ? { profile: memoryProfile, stale: false } : await this.readCachedProfile(url);
        const cachedProfile = cached.profile && (shallow || !cached.profile.shallow) ? cached.profile : null;
        const userProfile =
            cachedProfile && !cached.stale
                ? cachedProfile
                : await this.fetchUserProfileOrFallback(
                      url,
                      { fetch: authenticatedFetch ?? this.fetch, required: options.required ?? false, shallow },
                      cachedProfile,
                  );

        if (userProfile && userProfile === cachedProfile && !memoryProfile) {
            this.setState({ profiles: { ...this.profiles, [url]: userProfile } });
        }

        if (userProfile && markStale) {
            this.setState({ staleProfiles: arrayUnique(this.staleProfiles.concat([userProfile.webId])) });
        }

        return userProfile;
    }

    public rememberProfile(profile: SolidUserProfile): void {
        this.setState({
            profiles: {
                ...this.profiles,
                [profile.webId]: profile,
            },
            staleProfiles: arrayWithout(this.staleProfiles, profile.webId),
        });

        this.cacheProfile(profile);
    }

    public async forgetProfile(webId: string): Promise<void> {
        this.setState({ profiles: objectWithout(this.profiles, [webId]) });

        await Cache.delete(this.profileCacheKey(webId)).catch((error) =>
            Errors.reportDevelopmentError(error, `Could not delete '${webId}' profile from cache`),
        );
    }

    public async refreshUserProfile(): Promise<void> {
        if (!this.isLoggedIn()) {
            return;
        }

        await this.forgetProfile(this.user.webId);
        this.clearTypeIndexesCache();

        const user = await this.requireUserProfile(this.user.webId);

        this.transition({
            status: 'connected',
            user,
            session: {
                ...this.session,
                user,
            },
        });
    }

    public async updateProfile(updates: ProfileUpdates): Promise<void> {
        const user = this.requireUser();
        const updated = await updateSolidProfile(user, updates, this.fetch);

        if (updated) {
            await this.refreshUserProfile();
        }
    }

    public async editProfile(): Promise<void> {
        if (this.isLoggedIn()) {
            await UI.modal(ProfileEditModal, { user: this.user });

            return;
        }

        if (!this.wasLoggedIn()) {
            throw new Error('Cannot edit profile when not logged in');
        }

        const reconnect = await UI.confirm(
            translateWithDefault('solid.profile.disconnectedTitle', 'Account disconnected'),
            translateWithDefault(
                'solid.profile.disconnectedMessage',
                'You need to be connected to your account in order to edit your profile.',
            ),
            {
                dismissable: true,
                acceptText: translateWithDefault('solid.profile.reconnect', 'Reconnect'),
            },
        );

        if (reconnect) {
            await this.reconnect({ force: true });
        }
    }

    public async login(loginUrl: string, options: LoginOptions = {}): Promise<boolean> {
        if (isDevelopment() && loginUrl === 'dev') {
            loginUrl = 'http://localhost:3000';
        }

        if (!this.backend && !/^https?:\/\//.test(loginUrl)) {
            options.fallbackUrl ??= `http://${loginUrl}`;
            loginUrl = `https://${loginUrl}`;
        }

        if (this.isLoggedIn()) {
            return true;
        }

        if (this.loginOngoing) {
            throw new Error('Authentication already in progress');
        }

        if (!options.loading) {
            return this.attemptLogin(loginUrl, options);
        }

        return UI.loading(translateWithDefault('solid.loginOngoing', 'Logging in...'), () => {
            return this.attemptLogin(loginUrl, options);
        });
    }

    public async reconnect(options: ReconnectOptions = {}): Promise<void> {
        if (this.reconnectingPromise) {
            const isStartupRestore = !this.sessionRestored.isResolved();

            await this.reconnectingPromise;

            if (options.force && isStartupRestore && this.disconnectedReason === 'session-expired') {
                await this.reconnect(options);
            }

            return;
        }

        const { force, ...loginOptions } = options;

        if (this.isLoggedIn() || !this.previousSession || (this.sessionError !== null && !force)) {
            return;
        }

        this.reconnectingPromise = this.reconnectPreviousSession(loginOptions).finally(() => {
            this.reconnectingPromise = null;
        });

        return this.reconnectingPromise;
    }

    public async logout(force: boolean = false): Promise<void> {
        if (this.loginOngoing) {
            throw new Error('Cannot log out while authentication is in progress');
        }

        const [confirmLogout, options] = await this.confirmLogout(force);

        if (!confirmLogout || (!this.isLoggedIn() && !this.previousSession && !this.pendingLogin)) {
            return;
        }

        await UI.loading(translateWithDefault('solid.logoutOngoing', 'Logging out...'), async () => {
            await Events.emit('auth:before-logout');

            const isLive = this.isLoggedIn() || Boolean(this.lastIdentity);
            const authenticator = this.resolveAuthenticatorForLogout();

            this.lastIdentity = null;
            discardRedirectRoute();

            this.setState({
                dismissed: false,
                ...DEFAULT_STATE,
            });
            this.transition({ status: 'loggedOut', error: null }, { clearPersisted: true });

            if (authenticator) {
                if (isLive) {
                    await authenticator.logout();
                }

                await authenticator.forgetStoredSession();
            }

            if (options.wipeLocalData ?? true) {
                await Storage.purge();
            }

            await Events.emit('auth:logout');
            await Events.emit('auth:after-logout');
            await App.reload();
        });
    }

    public async whenLoggedIn<T>(callback: (session: AuthSession) => T): Promise<T> {
        if (this.isLoggedIn()) {
            return callback(this.session);
        }

        return new Promise((resolve) => {
            const onLogin = (session: AuthSession) => resolve(callback(session));

            Events.once('auth:login', onLogin);
        });
    }

    public dismiss(): void {
        this.setState({ dismissed: true });
    }

    public async findRegisteredContainers<T extends Container = Container>(
        modelClass: ModelConstructor,
        options: FindRegisteredContainersOptions<T> = {},
    ): Promise<ModelWithUrl<T>[]> {
        const typeIndexes = await this.findTypeIndexesForRegistration(options.registration);
        const containers = await Promise.all(
            typeIndexes.map((typeIndex) => typeIndex.findContainers(modelClass, options.containerModelClass)),
        );

        return arrayUnique(containers.flat(), (container) => container.url);
    }

    public async findRegisteredInstances<T extends Model>(
        modelClass: ModelConstructor<T>,
        options: FindRegisteredInstancesOptions = {},
    ): Promise<ModelWithUrl<T>[]> {
        const typeIndexes = await this.findTypeIndexesForRegistration(options.registration);
        const instances = await Promise.all(typeIndexes.map((typeIndex) => typeIndex.findInstances(modelClass)));

        return arrayUnique(instances.flat(), (instance) => instance.url);
    }

    public async findTypeIndexes(options: { fresh?: boolean } = {}): Promise<{
        publicTypeIndexes: ModelWithUrl<TypeIndex>[];
        privateTypeIndexes: ModelWithUrl<TypeIndex>[];
    }> {
        const [publicTypeIndexes, privateTypeIndexes] = await Promise.all([
            this.findPublicTypeIndexes(options),
            this.findPrivateTypeIndexes(options),
        ]);

        return { publicTypeIndexes, privateTypeIndexes };
    }

    public async findOrCreatePublicTypeIndex(): Promise<ModelWithUrl<TypeIndex>> {
        return (await this.findPublicTypeIndexes())[0] ?? (await this.createPublicTypeIndex());
    }

    public async findOrCreatePrivateTypeIndex(): Promise<ModelWithUrl<TypeIndex>> {
        return (await this.findPrivateTypeIndexes())[0] ?? (await this.createPrivateTypeIndex());
    }

    public async findPrivateTypeIndexes(options: { fresh?: boolean } = {}): Promise<ModelWithUrl<TypeIndex>[]> {
        return this.findTypeIndexesByVisibility('private', options);
    }

    public async findPublicTypeIndexes(options: { fresh?: boolean } = {}): Promise<ModelWithUrl<TypeIndex>[]> {
        return this.findTypeIndexesByVisibility('public', options);
    }

    public clearTypeIndexesCache(): void {
        if (!this.user) {
            return;
        }

        resetAsyncMemo(this.typeIndexesCacheKey(this.user.webId, 'public'));
        resetAsyncMemo(this.typeIndexesCacheKey(this.user.webId, 'private'));
    }

    public async readFileIfExists(url: string, options: ReadFileOptions = {}): Promise<Blob | null> {
        const localEngine = getLocalEngine();
        const localFile = await localEngine?.getLocalFile(url);

        if (localFile?.deleted) {
            return null;
        }

        if (localEngine && localFile?.hasLocalContents) {
            const blob = await localEngine.readFileIfExists(url);

            if (blob) {
                return blob;
            }
        }

        if (isLocalUrl(url)) {
            return null;
        }

        const useCache = options.cache ?? true;
        const cachedResponse = useCache ? await NetworkCache.get(url) : null;

        if (cachedResponse) {
            return cachedResponse.blob();
        }

        const blob = await getRemoteEngine()?.readFileIfExists(url);

        if (blob && useCache) {
            await NetworkCache.store(url, fileResponse(blob));
        }

        return blob ?? null;
    }

    public async readFile(url: string, options: ReadFileOptions = {}): Promise<Blob> {
        const blob = await this.readFileIfExists(url, options);

        if (!blob) {
            throw new DocumentNotFoundError(url);
        }

        return blob;
    }

    public async createPrivateContainer(options: CreateContainerOptions): Promise<ModelWithUrl<Container>> {
        return this.createContainer(options, 'private');
    }

    public async createPublicContainer(options: CreateContainerOptions): Promise<ModelWithUrl<Container>> {
        return this.createContainer(options, 'public');
    }

    protected transition(next: SolidSessionState, options?: { clearPersisted?: boolean }): void {
        switch (next.status) {
            case 'unknown':
                this.setState({
                    status: 'unknown',
                    disconnectedReason: null,
                    sessionError: null,
                    session: null,
                });
                break;

            case 'loggedOut':
                this.setState({
                    status: 'loggedOut',
                    disconnectedReason: null,
                    sessionError: next.error,
                    session: null,
                    ...(options?.clearPersisted ? { previousSession: null, pendingLogin: null } : {}),
                });
                break;

            case 'connecting':
                this.setState({
                    status: 'connecting',
                    disconnectedReason: null,
                    sessionError: null,
                    session: null,
                });
                break;

            case 'connected':
                this.setState({
                    status: 'connected',
                    disconnectedReason: null,
                    sessionError: null,
                    session: next.session,
                    previousSession: {
                        profile: next.user,
                        authenticator: next.session.authenticator.name,
                        loginUrl: next.session.loginUrl,
                    },
                    pendingLogin: null,
                });
                break;

            case 'disconnected':
                this.setState({
                    status: 'disconnected',
                    disconnectedReason: next.reason,
                    sessionError: next.error,
                    session: null,
                });
                break;
        }
    }

    protected isOnline(): boolean {
        return typeof navigator === 'undefined' ? true : navigator.onLine;
    }

    protected async createContainer(
        options: CreateContainerOptions,
        visibility: TypeIndexRegistration,
    ): Promise<ModelWithUrl<Container>> {
        const RemoteContainer = remote(Container);
        const existingContainer = await RemoteContainer.find(options.url);

        if (existingContainer && !options.reuseExisting) {
            throw new ContainerAlreadyInUse(existingContainer);
        }

        const remoteContainer = existingContainer ?? new RemoteContainer({ url: options.url, name: options.name });

        await remoteContainer.save();

        if (visibility === 'public') {
            await remoteContainer.updatePublicPermissions([SolidDocumentPermissions.Read]);
        }

        if (options.register) {
            const typeIndex =
                visibility === 'public'
                    ? await this.findOrCreatePublicTypeIndex()
                    : await this.findOrCreatePrivateTypeIndex();

            await remoteContainer.register(typeIndex, options.register);
        }

        const container = await Container.fromJsonLD(await remoteContainer.toJsonLD()).find(remoteContainer.url);

        return required(container);
    }

    protected override async boot(): Promise<void> {
        try {
            await this.bootSession();
        } catch (error) {
            this.sessionRestored.resolve();

            throw error;
        }

        if (this.status === 'loggedOut' && !this.previousSession && !this.authFailed()) {
            await this.startupAutoLogin();
        }
    }

    protected async bootSession(): Promise<void> {
        await Errors.booted;

        if (hasLocationQueryParameter('authenticator')) {
            this.setState({
                preferredAuthenticator: getLocationQueryParameter('authenticator') as AuthenticatorName,
            });
        }

        if (hasLocationQueryParameter('refreshProfile')) {
            this.setState({
                staleProfiles: arrayUnique(
                    this.staleProfiles.concat(
                        arrayFilter([this.session?.user.webId, this.previousSession?.profile.webId]),
                    ),
                ),
            });
        }

        this.prepareEngines();
        this.watchContainerFiles();

        if (this.canRestoreSessionInBackground()) {
            this.restoreSessionInBackground();

            return;
        }

        await this.restoreSession();

        this.sessionRestored.resolve();
    }

    protected async findTypeIndexesForRegistration(
        registration?: TypeIndexRegistration,
    ): Promise<ModelWithUrl<TypeIndex>[]> {
        const [publicTypeIndexes, privateTypeIndexes] = await Promise.all([
            registration === 'private' ? [] : this.findPublicTypeIndexes(),
            registration === 'public' ? [] : this.findPrivateTypeIndexes(),
        ]);

        return [...publicTypeIndexes, ...privateTypeIndexes];
    }

    protected async findTypeIndexesByUrl(
        urls: string[],
        registration: TypeIndexRegistration,
    ): Promise<ModelWithUrl<TypeIndex>[]> {
        const typeIndexes = await Promise.all(
            urls.map(async (url) => {
                const typeIndex = await TypeIndex.find(url);

                typeIndex?.setRegistration(registration);

                return typeIndex;
            }),
        );

        return arrayFilter(typeIndexes);
    }

    protected async createPublicTypeIndex(): Promise<ModelWithUrl<TypeIndex>> {
        return this.createTypeIndex('public');
    }

    protected async createPrivateTypeIndex(): Promise<ModelWithUrl<TypeIndex>> {
        return this.createTypeIndex('private');
    }

    protected async attemptLogin(loginUrl: string, options: LoginOptions): Promise<boolean> {
        const authenticatorName = options.authenticator ?? this.preferredAuthenticator ?? 'default';
        const handleLoginError =
            options.onError ??
            ((error: ErrorSource) => {
                if (App.isMounted()) {
                    void Errors.report(error);
                }
            });
        const staleTimeout = setTimeout(() => (this.loginStale = true), 10000);
        const previousState = this.sessionState;
        const previousDismissed = this.dismissed;

        this.loginOngoing = true;

        if (!this.previousSession) {
            this.transition({ status: 'connecting' });
        }

        try {
            const profile = options.skipProfile
                ? null
                : await this.getUserProfile(loginUrl, { markStale: true, shallow: true });
            const oidcIssuerUrl = profile?.oidcIssuerUrl ?? urlRoot(profile?.webId ?? loginUrl);
            const authenticator = this.getListeningAuthenticator(authenticatorName);

            this.setState({
                dismissed: false,
                pendingLogin: {
                    authenticator: authenticator.name ?? authenticatorName,
                    loginUrl,
                    kind: 'login',
                    ...(options.askForCredentials ? { askForCredentials: true } : {}),
                },
            });

            rememberRedirectRoute(undefined, { overwrite: true });

            await Events.emit('auth:before-login');

            // This should redirect away from the app, so in most cases
            // the rest of the code won't be reached.
            await authenticator.login(oidcIssuerUrl, {
                user: profile,
                clientId: options.clientId ?? undefined,
                tokenType: options.tokenType ?? undefined,
                askForCredentials: options.askForCredentials ?? undefined,
                redirectUrl: options.redirectUrl ?? undefined,
                ...options.extra,
            });

            return true;
        } catch (error) {
            discardRedirectRoute();

            this.setState({
                pendingLogin: null,
                dismissed: previousDismissed,
            });

            if (error instanceof AuthenticationCancelledError) {
                this.transition(previousState);

                return false;
            }

            if (options.fallbackUrl) {
                this.transition(previousState);

                return after().then(() => this.login(options.fallbackUrl ?? '', objectWithout(options, 'fallbackUrl')));
            }

            this.disconnectOrLogOut(previousState.status === 'disconnected' ? previousState.reason : 'login-required', {
                kind: 'failed',
                error,
            });

            handleLoginError(error);

            return false;
        } finally {
            clearTimeout(staleTimeout);

            this.setState({
                loginOngoing: false,
                loginStale: false,
            });
        }
    }

    private async reconnectPreviousSession(loginOptions: Omit<ReconnectOptions, 'force'>): Promise<void> {
        const previousSession = this.previousSession;

        if (!previousSession) {
            return;
        }

        if (this.disconnectedReason === 'started-offline') {
            if (this.isOnline()) {
                await this.withLoginOngoing(() => this.restoreSession({ force: true, loginOptions }));
            }

            return;
        }

        const lastIdentity = this.lastIdentity;

        if (
            this.disconnectedReason === 'pod-unreachable' &&
            lastIdentity &&
            lastIdentity.identity.webId === previousSession.profile.webId &&
            lastIdentity.authenticator.getAuthenticatedFetch()
        ) {
            discardRedirectRoute();

            await this.withLoginOngoing(() =>
                this.connectIdentity(lastIdentity.authenticator, lastIdentity.identity, lastIdentity.loginUrl),
            );

            return;
        }

        await this.login(previousSession.loginUrl, {
            authenticator: previousSession.authenticator,
            ...loginOptions,
            askForCredentials:
                this.disconnectedReason === 'account-mismatch' || (loginOptions.askForCredentials ?? undefined),
            loading: loginOptions.loading ?? false,
        });
    }

    private async withLoginOngoing(operation: () => Promise<void>): Promise<void> {
        this.setState({ loginOngoing: true });

        try {
            await operation();
        } finally {
            this.setState({ loginOngoing: false });
        }
    }

    private canRestoreSessionInBackground(): boolean {
        if (!this.previousSession || this.pendingLogin || isReturningFromProvider(globalThis.location.href)) {
            return false;
        }

        if (!App.plugin('@aerogel/local-first') || !this.isOnline() || !this.reconnectOnStartup()) {
            return false;
        }

        return !this.getListeningAuthenticator(this.previousSession.authenticator).capabilities.silentRestoreLeavesPage;
    }

    private restoreSessionInBackground(): void {
        this.setState({ loginOngoing: true });

        this.reconnectingPromise = App.ready
            .then(() => this.withLoginOngoing(() => this.restoreSession()))
            .catch((error) => void App.mounted.then(() => Errors.report(error)))
            .finally(() => {
                this.reconnectingPromise = null;
                this.sessionRestored.resolve();
            });
    }

    private async restoreSession(
        options: { force?: boolean; loginOptions?: Omit<ReconnectOptions, 'force'> } = {},
    ): Promise<void> {
        const currentUrl = globalThis.location.href;
        const { force = false, loginOptions } = options;

        if (isReturningFromProvider(currentUrl)) {
            await this.completeProviderRedirect(currentUrl);

            return;
        }

        if (this.pendingLogin) {
            const { kind, loginUrl } = this.pendingLogin;

            this.setState({ pendingLogin: null });
            discardRedirectRoute();
            await this.handleRestoreOutcome(kind === 'restore' ? { kind: 'none' } : { kind: 'unanswered', loginUrl });

            return;
        }

        const authenticatorName = this.previousSession?.authenticator ?? this.preferredAuthenticator ?? 'default';
        const authenticator = this.getListeningAuthenticator(authenticatorName);
        const hasStoredSession = await authenticator.hasStoredSession();

        if (!this.previousSession && !hasStoredSession) {
            this.transition({ status: 'loggedOut', error: null });

            return;
        }

        if (!this.isOnline()) {
            if (this.previousSession) {
                this.disconnectOrLogOut('started-offline', null);

                return;
            }

            if (authenticator.capabilities.silentRestoreLeavesPage) {
                this.transition({ status: 'loggedOut', error: null });

                return;
            }
        }

        if (!force && !this.reconnectOnStartup()) {
            this.disconnectOrLogOut('login-required', null);

            return;
        }

        if (!hasStoredSession) {
            await this.handleRestoreOutcome({ kind: 'expired' }, { force, loginOptions });

            return;
        }

        const restoreLeavesPage = authenticator.capabilities.silentRestoreLeavesPage;

        if (restoreLeavesPage) {
            this.setState({
                pendingLogin: {
                    authenticator: authenticator.name ?? authenticatorName,
                    loginUrl: this.previousSession?.loginUrl,
                    kind: 'restore',
                },
            });

            rememberRedirectRoute(undefined, { overwrite: true });
        }

        if (!this.previousSession) {
            this.transition({ status: 'connecting' });
        }

        let identity: AuthenticatedIdentity | null = null;

        try {
            identity = await authenticator.restore();
        } catch (error) {
            await this.handleRestoreOutcome({ kind: 'provider-error', error });

            return;
        } finally {
            if (restoreLeavesPage && this.getState('pendingLogin')?.kind === 'restore') {
                this.setState({ pendingLogin: null });
            }
        }

        if (!identity) {
            await this.handleRestoreOutcome({ kind: 'expired' }, { force, loginOptions });

            return;
        }

        await this.connectIdentity(authenticator, identity, this.previousSession?.loginUrl ?? identity.webId);
    }

    private async completeProviderRedirect(url: string): Promise<void> {
        const pendingLogin = this.pendingLogin;
        const authenticator = this.getListeningAuthenticator(
            pendingLogin?.authenticator ??
                this.previousSession?.authenticator ??
                this.preferredAuthenticator ??
                'default',
        );
        const providerError = getProviderError(url);

        this.setState({ pendingLogin: null });

        if (providerError) {
            await silenced(authenticator.dismissRedirect(url));

            clearProviderParamsFromLocation();

            await this.handleRestoreOutcome(classifyProviderError(providerError.code, providerError.description));

            return;
        }

        try {
            const identity = await authenticator.handleRedirect(url);

            if (!identity) {
                clearProviderParamsFromLocation();

                await this.handleRestoreOutcome({ kind: 'none' });

                return;
            }

            const loginUrl = pendingLogin?.loginUrl || this.previousSession?.loginUrl || identity.webId;

            await this.connectIdentity(authenticator, identity, loginUrl);
        } catch (error) {
            clearProviderParamsFromLocation();

            await this.handleRestoreOutcome({ kind: 'provider-error', error });
        }
    }

    private async connectIdentity(
        authenticator: Authenticator,
        identity: AuthenticatedIdentity,
        loginUrl: string,
    ): Promise<void> {
        if (this.previousSession && identity.webId !== this.previousSession.profile.webId) {
            const expectedWebId = this.previousSession.profile.webId;

            await authenticator.logout();

            discardRedirectRoute();

            this.disconnectOrLogOut('account-mismatch', null);

            await Events.emit('auth:account-mismatch', {
                webId: identity.webId,
                expectedWebId,
            });

            return;
        }

        let user: CompleteSolidUserProfile;

        try {
            user = await this.requireUserProfile(identity.webId, { fetch: identity.fetch });
        } catch (error) {
            const refused = isRefusedByPod(error);

            discardRedirectRoute();

            this.lastIdentity = refused ? null : { authenticator, identity, loginUrl };
            this.disconnectOrLogOut(refused ? 'login-required' : 'pod-unreachable', { kind: 'failed', error });

            return;
        }

        this.lastIdentity = null;

        const session: AuthSession = {
            user,
            loginUrl,
            authenticator,
        };

        this.transition({
            status: 'connected',
            user,
            session,
        });

        if (this.staleProfiles.includes(user.webId)) {
            await this.refreshUserProfile();
        }

        if (!App.plugin('@aerogel/local-first')) {
            setEngine(this.requireEngine());
        }

        setRemoteEngine(this.requireEngine());

        await Events.emit('auth:login', this.session ?? session);
    }

    private async handleRestoreOutcome(
        outcome: RestoreOutcome,
        options: { force?: boolean; loginOptions?: Omit<ReconnectOptions, 'force'> } = {},
    ): Promise<void> {
        switch (outcome.kind) {
            case 'expired':
                this.disconnectOrLogOut('session-expired', null);
                options.force && (await this.loginAgain(options.loginOptions));
                break;

            case 'none':
            case 'cancelled':
                discardRedirectRoute();
                this.disconnectOrLogOut('login-required', null);
                break;

            case 'provider-error':
                discardRedirectRoute();
                this.disconnectOrLogOut('provider-unreachable', { kind: 'failed', error: outcome.error });
                break;

            case 'unanswered':
                this.disconnectOrLogOut('login-required', { kind: 'unanswered', loginUrl: outcome.loginUrl });
                break;
        }
    }

    private async loginAgain(loginOptions: Omit<ReconnectOptions, 'force'> = {}): Promise<void> {
        if (!this.previousSession) {
            return;
        }

        this.setState({ loginOngoing: false });

        await this.login(this.previousSession.loginUrl, {
            authenticator: this.previousSession.authenticator,
            ...loginOptions,
            loading: loginOptions.loading ?? false,
        });
    }

    private disconnectOrLogOut(reason: SolidDisconnectedReason, error: SolidSessionError | null): void {
        if (!this.previousSession) {
            this.transition({ status: 'loggedOut', error });

            return;
        }

        this.transition({ status: 'disconnected', reason, user: this.previousSession.profile, error });
    }

    private getListeningAuthenticator(name: AuthenticatorName): Authenticator {
        const authenticator = getAuthenticator(name) ?? getAuthenticator('default');

        if (!authenticator) {
            return fail(`Authenticator '${name}' not found`);
        }

        if (!this.listenedAuthenticators.has(authenticator)) {
            this.listenedAuthenticators.add(authenticator);

            authenticator.addListener({
                onSessionEnded: () => {
                    if (toRaw(this.session?.authenticator) !== authenticator) {
                        return;
                    }

                    this.disconnectOrLogOut('session-expired', null);
                },
                onAuthenticatedFetchReady: (fetch) => Events.emit('auth:fetch-ready', fetch),
            });
        }

        return authenticator;
    }

    private resolveAuthenticatorForLogout(): Authenticator | null {
        if (this.session?.authenticator) {
            return this.session.authenticator;
        }

        const name =
            this.previousSession?.authenticator ??
            this.pendingLogin?.authenticator ??
            this.preferredAuthenticator ??
            'default';

        return getAuthenticator(name) ?? getAuthenticator('default') ?? null;
    }

    private profileCacheKey(webId: string): string {
        return `solid:profile:${webId}`;
    }

    private typeIndexesCacheKey(webId: string, visibility: TypeIndexRegistration): string {
        return `${webId}-${visibility}TypeIndexes`;
    }

    private async findTypeIndexesByVisibility(
        visibility: TypeIndexRegistration,
        options: { fresh?: boolean } = {},
    ): Promise<ModelWithUrl<TypeIndex>[]> {
        const user = this.requireUser();
        const cacheKey = this.typeIndexesCacheKey(user.webId, visibility);
        const urls = visibility === 'public' ? user.publicTypeIndexUrls : user.privateTypeIndexUrls;

        if (options.fresh) {
            resetAsyncMemo(cacheKey);
        }

        return asyncMemo(cacheKey, async () => {
            if (this.backend) {
                return visibility === 'private' ? this.backend.findPrivateTypeIndexes(user) : [];
            }

            return this.findTypeIndexesByUrl(urls, visibility);
        });
    }

    private async createTypeIndex(visibility: TypeIndexRegistration): Promise<ModelWithUrl<TypeIndex>> {
        const user = this.requireUser();
        const typeIndex =
            visibility === 'public' ? await TypeIndex.createPublic(user) : await TypeIndex.createPrivate(user);

        return tap(typeIndex, () => {
            if (visibility === 'public') {
                user.publicTypeIndexUrls = arrayUnique([...user.publicTypeIndexUrls, typeIndex.url]);
            } else {
                user.privateTypeIndexUrls = arrayUnique([...user.privateTypeIndexUrls, typeIndex.url]);
            }

            setAsyncMemo(this.typeIndexesCacheKey(user.webId, visibility), [typeIndex]);

            this.rememberProfile(user);
        });
    }

    private async fetchUserProfile(
        url: string,
        options: { fetch: Fetch; required: boolean; shallow: boolean },
    ): Promise<SolidUserProfile | null> {
        if (this.backend) {
            const backendProfile = await this.backend.getUserProfile(url);

            return tap(backendProfile, () => backendProfile && this.rememberProfile(backendProfile));
        }

        let profileStore: SolidStore | null = null;
        const profile = await fetchLoginUserProfile(url, {
            ...options,
            onLoaded(store) {
                profileStore = store;
            },
        });

        if (!profile) {
            return null;
        }

        if (profileStore) {
            await Events.emit('solid:user-profile-loaded', [profile, profileStore]);
        }

        this.rememberProfile(profile);

        return profile;
    }

    private async fetchUserProfileOrFallback(
        url: string,
        options: { fetch: Fetch; required: boolean; shallow: boolean },
        fallback: SolidUserProfile | null,
    ): Promise<SolidUserProfile | null> {
        try {
            return (await this.fetchUserProfile(url, options)) ?? fallback;
        } catch (error) {
            if (!fallback) {
                throw error;
            }

            Errors.reportDevelopmentError(error, `Could not refresh '${url}' profile, using cached profile`);

            return fallback;
        }
    }

    private async readCachedProfile(webId: string): Promise<{ profile?: SolidUserProfile; stale: boolean }> {
        const entry = await silenced(Cache.getEntry<SolidUserProfile>(this.profileCacheKey(webId)));

        if (!entry) {
            return { stale: false };
        }

        return { profile: entry.value, stale: Cache.isStale(entry, PROFILE_MAX_AGE) };
    }

    private cacheProfile(profile: SolidUserProfile): void {
        Cache.set(this.profileCacheKey(profile.webId), profile, { maxAge: PROFILE_RETENTION }).catch((error) =>
            Errors.reportDevelopmentError(error, `Could not cache '${profile.webId}' profile`),
        );
    }

    private async confirmLogout(force: boolean): Promise<[boolean, { wipeLocalData?: boolean }]> {
        if (!App.plugin('@aerogel/local-first')) {
            return [true, { wipeLocalData: false }];
        }

        const isSyncReady = !!App.service('$localFirst')?.ready;

        if (force) {
            return [true, { wipeLocalData: isSyncReady }];
        }

        const hasLocalChanges = !!App.service('$localFirst')?.dirty;
        const { title, message, checkboxes } = this.getLogoutPromptOptions(isSyncReady, hasLocalChanges);

        return UI.confirm(title, message, {
            acceptText: translateWithDefault('solid.logoutConfirmAccept', 'Log out'),
            acceptVariant: 'danger',
            cancelText: translateWithDefault('solid.logoutConfirmCancel', translateWithDefault('ui.cancel', 'Cancel')),
            checkboxes,
        });
    }

    private getLogoutPromptOptions(isSyncReady: boolean, hasLocalChanges: boolean) {
        if (!isSyncReady) {
            return {
                title: translateWithDefault('solid.disconnectConfirmTitle', 'Disconnect account?'),
                message: translateWithDefault(
                    'solid.disconnectConfirmMessage',
                    "You'll need to introduce your credentials again to connect to your Solid POD.",
                ),
                checkboxes: {
                    wipeLocalData: {
                        label: translateWithDefault('solid.logoutConfirmWipe', 'Also remove all existing data'),
                        default: false,
                    },
                },
            };
        }

        return {
            title: translateWithDefault('solid.logoutConfirmTitle', 'Log out from this device?'),
            message: hasLocalChanges
                ? translateWithDefault(
                      'solid.logoutConfirmMessageWithLocalChanges',
                      "There are some changes that haven't been synchronized and will be lost, " +
                          'but the rest of the data will remain in your Solid POD.',
                  )
                : translateWithDefault(
                      'solid.logoutConfirmMessage',
                      'Logging out will remove all the data from this device, ' +
                          "but you'll still have it in your Solid POD.",
                  ),
            checkboxes: hasLocalChanges
                ? {
                      wipeLocalData: {
                          label: translateWithDefault(
                              'solid.logoutConfirmWipeNotice',
                              "I understand that changes that haven't been synchronized will be lost.",
                          ),
                          default: false,
                          required: true,
                      },
                  }
                : undefined,
        };
    }

    private prepareEngines(): void {
        const publicEngine =
            this.backend?.engine ??
            new SolidEngine({
                rateLimitsRetries: this.rateLimitsRetries,
                rateLimitsMaxDelays: this.rateLimitsMaxDelays,
            });

        setRemoteEngine(publicEngine);
    }

    private watchContainerFiles(): void {
        Container.on('file-uploaded', async ({ url, blob }) => {
            if (!getLocalEngine()) {
                await NetworkCache.store(url, fileResponse(blob));
            }

            await Events.emit('solid:file-uploaded', { url });
        });

        Container.on('file-deleted', async ({ url }) => {
            await NetworkCache.delete(url);
            await Events.emit('solid:file-deleted', { url });
        });
    }

    private async startupAutoLogin(): Promise<void> {
        if (this.hasLoggedIn()) {
            return;
        }

        const loginUrl = getLocationQueryParameter('loginWith');

        if (!loginUrl) {
            return;
        }

        await this.login(loginUrl, {
            onError: (error) => {
                if (App.isMounted()) {
                    void Errors.report(error);
                } else {
                    void App.mounted.then(() => Errors.report(error));
                }
            },
        });
    }

    private getAutoReconnectParam(): boolean | null {
        return hasLocationQueryParameter('autoReconnect')
            ? parseBoolean(getLocationQueryParameter('autoReconnect'))
            : null;
    }

    private reconnectOnStartup(): boolean {
        return this.getAutoReconnectParam() ?? this.autoReconnect;
    }
}

export default facade(SolidService);

declare module '@aerogel/core' {
    export interface EventsPayload {
        'auth:fetch-ready': Fetch;
        'auth:before-login': void;
        'auth:login': AuthSession;
        'auth:account-mismatch': AccountMismatchEventPayload;
        'auth:before-logout': void;
        'auth:logout': void;
        'auth:after-logout': void;
        'solid:user-profile-loaded': [SolidUserProfile, SolidStore];
        'solid:file-uploaded': SolidFileEventPayload;
        'solid:file-updated': SolidFileEventPayload;
        'solid:file-deleted': SolidFileEventPayload;
    }
}
