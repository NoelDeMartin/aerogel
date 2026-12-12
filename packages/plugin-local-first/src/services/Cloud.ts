import {
    App,
    Browser,
    Errors,
    EventListenerPriorities,
    Events,
    NetworkCache,
    UI,
    translateWithDefault,
} from '@aerogel/core';
import type { ButtonVariant, ErrorSource } from '@aerogel/core';
import FileConflictModal from '@aerogel/plugin-local-first/components/FileConflictModal.vue';
import ResourceConflictModal from '@aerogel/plugin-local-first/components/ResourceConflictModal.vue';
import { getCloudRegistration } from '@aerogel/plugin-local-first/utils/cloud';
import { Solid, fileResponse } from '@aerogel/plugin-solid';
import { bootSync, refreshTrackedModels, trackModels, useLocalChanges } from '@aerogel/reactivity';
import {
    after,
    facade,
    getLocationQueryParameter,
    hasLocationQueryParameter,
    isArray,
    isTesting,
    objectOnly,
    parseBoolean,
    required,
    silenced,
} from '@noeldemartin/utils';
import { FilesSyncStrategies, Sync, getBootedModels, isCoreModel, isFileConflict } from 'soukai-bis';
import type {
    DocumentFailedEvent,
    FileConflict,
    FileConflictResolution,
    FileFailedEvent,
    FilePushedEvent,
    ModelConstructor,
    ModelsRegistrationFailedEvent,
    ResourceConflict,
    ResourceConflictResolution,
    SetupContainerUrls,
    SyncApplicationModel,
    SyncCompletedEvent,
    SyncConflict,
    SyncConflictResolution,
    SyncFilesConfig,
    SyncJob,
    SyncProperties,
    SyncSetupState,
    SyncSession,
    SyncSource,
} from 'soukai-bis';
import { watch, watchEffect } from 'vue';

import Service, { CloudStatus } from './Cloud.state';
import type { CloudFiles, TCloudStatus } from './Cloud.state';

export type { SetupContainerUrls } from 'soukai-bis';
export type { CloudFiles, CloudFilesConfig } from './Cloud.state';

export type CloudRegistration = boolean | RegisterOptions | undefined;

export type ConflictPrompt = ResourceConflictPrompt | FileConflictPrompt;
export type ConflictHandlerResult = SyncConflictResolution | ConflictPrompt | undefined;
export type ConflictHandler = (conflict: SyncConflict) => ConflictHandlerResult | Promise<ConflictHandlerResult>;

export type CloudSetupStatus =
    | 'config'
    | 'reconnecting'
    | 'disconnected'
    | 'stopped'
    | 'offline'
    | 'failed'
    | 'running';

export interface RegisterOptions {
    path?: string;
    depth?: number;
    public?: boolean;
    singleton?: boolean;
    files?: CloudFiles;
}

export interface SyncOptions {
    refreshUserProfile?: boolean;
}

export interface SetupOptions {
    containerUrls?: SetupContainerUrls;
}

export interface ResourceConflictPrompt {
    title?: string;
    message?: string;
    deleteText?: string;
    deleteVariant?: ButtonVariant;
    restoreText?: string;
    restoreVariant?: ButtonVariant;
}

export interface FileConflictPrompt {
    title?: string;
    message?: string;
    keepLocalText?: string;
    keepLocalVariant?: ButtonVariant;
    keepRemoteText?: string;
    keepRemoteVariant?: ButtonVariant;
    downloadLocalText?: string;
    downloadRemoteText?: string;
}

export interface SyncCompletedPayload {
    succeeded: boolean;
}

export class CloudService extends Service {
    public conflictHandler: ConflictHandler | null = null;
    public maxErrors?: number;
    public maxExternalErrors?: number;
    protected pollingInterval: ReturnType<typeof setInterval> | null = null;
    private syncModels: SyncApplicationModel[] = [];
    private syncStartedAt = 0;
    private syncInProgress = false;
    private pendingPollSync = false;
    private registrationError: unknown = null;

    public async setup(options: SetupOptions = {}): Promise<void> {
        if (this.setupRunning) {
            return;
        }

        const resuming = this.setupOngoing;

        this.setState({
            setupOngoing: true,
            setupRunning: true,
            setupStopped: false,
            setupDismissed: false,
            setupError: null,
            ...(options.containerUrls && { setupContainerUrls: this.normalizeContainerUrls(options.containerUrls) }),
        });

        await Browser.withScreenLock(async () => {
            try {
                resuming || (await Events.emit('cloud:setup-started'));

                await this.startOrResumeSyncSetup();
            } catch (error) {
                this.setupError = error as ErrorSource;
            } finally {
                this.setupRunning = false;
            }
        });
    }

    public get setupStatus(): CloudSetupStatus {
        const busy = this.setupRunning || this.syncing;

        if (!this.setupOngoing) {
            return 'config';
        }

        if (Solid.loginOngoing) {
            return 'reconnecting';
        }

        if (!Solid.isLoggedIn()) {
            return 'disconnected';
        }

        if (this.setupStopped && !busy) {
            return 'stopped';
        }

        if (this.offline) {
            return 'offline';
        }

        if ((this.setupError ?? this.syncError) && !busy) {
            return 'failed';
        }

        return 'running';
    }

    public async stopSetup(): Promise<void> {
        if (!this.setupOngoing) {
            return;
        }

        this.setupStopped = true;

        await this.syncJob?.cancel();
    }

    public async getDefaultSetupContainerUrls(): Promise<SetupContainerUrls> {
        return this.requireSyncSession().getDefaultSetupContainerUrls();
    }

    public dismissSetup(): void {
        this.setupDismissed = true;
    }

    public async sync(options: SyncOptions = {}): Promise<void> {
        if (!Solid.isLoggedIn() || !this.ready || !this.isSessionOnline()) {
            return;
        }

        if (this.setupOngoing && this.setupStopped) {
            return;
        }

        if (options.refreshUserProfile) {
            await Solid.refreshUserProfile();
        }

        await Sync.session?.synchronize();

        if (isTesting() && this.syncError) {
            throw this.syncError;
        }
    }

    public deferSync(): void {
        Sync.deferAutoPush();
    }

    public async resumeSync(): Promise<void> {
        await Sync.resumeAutoPush();

        if (Sync.autoPushDeferred || !this.pendingPollSync) {
            return;
        }

        this.pendingPollSync = false;

        if (!this.pollingEnabled) {
            return;
        }

        Sync.session?.cancelScheduledPush();
        void this.sync();
    }

    public async withDeferredSync<T>(operation: () => Promise<T> | T): Promise<T> {
        this.deferSync();

        let result: T;

        try {
            result = await operation();
        } catch (error) {
            await silenced(this.resumeSync());

            throw error;
        }

        await this.resumeSync();

        return result;
    }

    public async addSource(source: SyncSource): Promise<void> {
        await Sync.addSource(source);
    }

    public hasSource(source: SyncSource): boolean {
        return Sync.hasSource(source);
    }

    public isInSource(url: string): boolean {
        return Sync.isInSource(url);
    }

    public async removeSource(source: SyncSource): Promise<void> {
        await Sync.removeSource(source);
        await this.refreshTrackedModels();
    }

    public requireRemoteContainerUrl(modelClass: ModelConstructor): string {
        return this.requireSyncSession().requireRemoteContainerUrl(modelClass);
    }

    protected override async boot(): Promise<void> {
        await Solid.booted;
        await this.trackModels();
        await this.bootSync();

        this.watchLocalChanges();

        Solid.isLoggedIn() && (await this.login());

        globalThis.addEventListener('online', () => {
            Sync.session?.setOnline(true);

            this.resumesSetup() && Sync.session?.connected && void this.setup();
        });
        globalThis.addEventListener('offline', () => Sync.session?.setOnline(false));

        watch(
            () => Solid.session?.user,
            (user) => !user && Sync.session?.disconnect(),
            { flush: 'sync' },
        );

        watch(
            () => this.autoPush,
            (autoPush) => Sync.session?.setAutoPush(autoPush),
            { flush: 'sync' },
        );

        watch(
            () => this.autoPushDelay,
            (autoPushDelay) => Sync.session?.setAutoPushDelay(autoPushDelay),
            { flush: 'sync' },
        );

        Events.on('auth:login', () => this.onLogin());
        Events.on('auth:before-logout', () => this.beforeLogout());
        Events.on('auth:logout', () => this.logout());
        Events.on('auth:after-logout', () => this.refreshTrackedModels());
        Events.on('purge-storage', () => this.refreshTrackedModels());
        Events.on('purge-storage', { priority: EventListenerPriorities.Low }, () =>
            Sync.session?.refreshLocalChanges(),
        );
        Events.once('application-mounted', () => this.onApplicationMounted());

        watchEffect(() => {
            this.pollingInterval && clearInterval(this.pollingInterval);

            if (!this.pollingEnabled) {
                this.pollingInterval = null;
                this.pendingPollSync = false;

                return;
            }

            this.pollingInterval = setInterval(() => this.poll(), this.pollingMinutes * 60 * 1000);
        });
    }

    protected getSyncModel(modelClass: ModelConstructor, register: CloudRegistration): SyncApplicationModel {
        const options = typeof register === 'object' ? register : {};
        const files = this.normalizeCloudFiles(options.files ?? this.getRegisteredFiles(modelClass));

        return {
            model: modelClass,
            files: files.length > 0 ? files : undefined,
            registration: register
                ? {
                      path: options.path,
                      public: options.public,
                      mode: options.singleton ? 'instance' : 'container',
                  }
                : false,
        };
    }

    protected async track(modelClass: ModelConstructor, options: { register?: CloudRegistration } = {}): Promise<void> {
        if (options.register === false || this.syncModels.some(({ model }) => model === modelClass)) {
            return;
        }

        this.syncModels.push(this.getSyncModel(modelClass, options.register));

        if (options.register) {
            this.initializeTrackedModels(modelClass, options.register);
        }
    }

    protected async resolveConflict(conflict: SyncConflict): Promise<SyncConflictResolution> {
        const result = await this.conflictHandler?.(conflict);

        if (typeof result === 'string') {
            return result;
        }

        return isFileConflict(conflict)
            ? this.promptFileConflict(conflict, result)
            : this.promptResourceConflict(conflict, result);
    }

    protected async promptResourceConflict(
        conflict: ResourceConflict,
        prompt?: ResourceConflictPrompt,
    ): Promise<ResourceConflictResolution> {
        const { response } = (await UI.modal(ResourceConflictModal, { conflict, prompt })) as unknown as {
            response: ResourceConflictResolution | null;
        };

        return response ?? 'delete';
    }

    protected async promptFileConflict(
        conflict: FileConflict,
        prompt?: FileConflictPrompt,
    ): Promise<FileConflictResolution> {
        const { response } = (await UI.modal(FileConflictModal, { conflict, prompt })) as unknown as {
            response: FileConflictResolution | null;
        };

        return response ?? 'keep-local';
    }

    protected async onApplicationMounted(): Promise<void> {
        if (this.setupOngoing) {
            this.resumesSetup() && Solid.isLoggedIn() && (await this.setup());

            return;
        }

        if (!this.syncOnStartup()) {
            return;
        }

        await this.sync();
    }

    protected async onLogin(): Promise<void> {
        await this.login();

        if (this.resumesSetup() && App.isMounted()) {
            await this.setup();
        }
    }

    protected async login(): Promise<void> {
        await Sync.session?.disconnect();
        await Sync.connect({
            online: isTesting('e2e') || navigator.onLine,
            autoPush: this.autoPush,
            autoPushDelay: this.autoPushDelay,
            maxErrors: this.maxErrors,
            maxExternalErrors: this.maxExternalErrors,
            profileManager: {
                getProfile: () => Solid.requireUser(),
                findTypeIndexes: () => Solid.findTypeIndexes(),
                createPublicTypeIndex: () => Solid.findOrCreatePublicTypeIndex(),
                createPrivateTypeIndex: () => Solid.findOrCreatePrivateTypeIndex(),
                onProfileUpdated: (profile) => Solid.rememberProfile(profile),
            },
            resolveConflict: this.resolveConflict.bind(this),
            onModelsRegistered: () => Solid.clearTypeIndexesCache(),
            onUpdated: this.onSyncUpdated.bind(this),
            onSyncStarted: this.onSyncStarted.bind(this),
            onSyncCompleted: this.onSyncCompleted.bind(this),
            onSyncFailed: this.onSyncFailed.bind(this),
            onModelsRegistrationFailed: this.onSyncModelsRegistrationFailed.bind(this),
            onDocumentFailed: this.onSyncDocumentFailed.bind(this),
            onFileFailed: this.onSyncFileFailed.bind(this),
            onFilePushed: this.onSyncFilePushed.bind(this),
            onFileUpdated: this.onSyncFileUpdated.bind(this),
        });
    }

    protected async bootSync(): Promise<void> {
        await bootSync({
            models: this.syncModels,
            storageProvider: {
                getSetupState: () => this.setupState ?? null,
                setSetupState: (setupState) => this.setSetupState(setupState),
                getContainerUrls: () => this.containerUrls,
                setContainerUrls: (containerUrls) => (this.containerUrls = containerUrls),
                getSources: () => this.sources,
                setSources: (sources) => (this.sources = sources),
            },
        });
    }

    protected async beforeLogout(): Promise<void> {
        await Sync.session?.disconnect({ reset: true });
    }

    protected logout(): void {
        this.pendingPollSync = false;
        this.setState(this.getInitialState());
    }

    protected poll(): void {
        if (Sync.autoPushDeferred) {
            this.pendingPollSync = true;

            return;
        }

        void this.sync();
    }

    protected watchLocalChanges(): void {
        watch(useLocalChanges().count, (count) => (this.localChangesCount = count), { immediate: true });
    }

    protected initializeTrackedModels(modelClass: ModelConstructor, register: true | RegisterOptions): void {
        trackModels(modelClass, { depth: typeof register === 'object' ? register.depth : undefined });
    }

    private async onSyncUpdated(changes: Partial<SyncProperties>): Promise<void> {
        if (changes.activeJob !== undefined) {
            this.syncJob = changes.activeJob;

            this.cancelJobIfSetupStopped(changes.activeJob);
        }

        if ('error' in changes) {
            this.syncError = changes.error;
        }

        this.setState(objectOnly(changes, ['failedDocuments', 'failedFiles']));

        if (!this.syncInProgress) {
            this.status = this.getCloudStatus();
        }
    }

    private async setSetupState(setupState: SyncSetupState | null): Promise<void> {
        const becameReady = !this.ready && !!setupState;

        this.setupState = setupState;

        if (setupState === 'migrated') {
            await this.trackFirstSyncSetup();
        }

        if (becameReady) {
            await Events.emit('cloud:ready');
        }

        if (setupState === 'completed') {
            await this.completeSetup();
        }
    }

    private async onSyncStarted(): Promise<void> {
        const wasSyncing = this.syncInProgress;

        this.syncInProgress = true;
        this.syncStartedAt = Date.now();
        this.status = CloudStatus.Syncing;

        if (!wasSyncing) {
            Browser.acquireScreenLock();
        }

        await Events.emit('cloud:sync-started');
    }

    private async onSyncCompleted({ cancelled, error }: SyncCompletedEvent): Promise<void> {
        const succeeded = !cancelled && !error;
        const registrationError = this.registrationError;

        this.registrationError = null;

        try {
            if (succeeded) {
                await this.reportSyncWarnings(registrationError);
            }

            if (succeeded && !isTesting('unit')) {
                await after({ milliseconds: Math.max(500, 1000 - (Date.now() - this.syncStartedAt)) });
            }
        } finally {
            const wasSyncing = this.syncInProgress;

            this.syncInProgress = false;
            this.status = this.getCloudStatus();

            if (wasSyncing) {
                Browser.releaseScreenLock();
            }

            await Events.emit('cloud:sync-completed', { succeeded });
        }
    }

    private async onSyncFailed(error: unknown): Promise<void> {
        if (isTesting()) {
            return;
        }

        await Errors.report(error, translateWithDefault('cloud.syncFailed', 'Sync failed'));
    }

    private onSyncModelsRegistrationFailed({ error }: ModelsRegistrationFailedEvent): void {
        this.registrationError ??= error;
    }

    private async onSyncDocumentFailed(event: DocumentFailedEvent): Promise<void> {
        await Events.emit('cloud:sync-document-failed', event);
    }

    private async onSyncFileFailed(event: FileFailedEvent): Promise<void> {
        await Events.emit('cloud:sync-file-failed', event);
    }

    private async onSyncFilePushed({ url, blob }: FilePushedEvent): Promise<void> {
        await NetworkCache.store(url, fileResponse(blob));
    }

    private async onSyncFileUpdated(url: string): Promise<void> {
        await NetworkCache.delete(url);
        await Events.emit('solid:file-updated', { url });
    }

    private async reportSyncWarnings(registrationError: unknown): Promise<void> {
        if (registrationError) {
            await Errors.report(
                registrationError,
                translateWithDefault(
                    'cloud.registrationFailed',
                    'Some data could not be registered in your Solid POD, other apps may not find it',
                ),
            );
        }

        if (this.hasSyncWarnings) {
            await Errors.report(
                this.getSyncWarningsError(),
                translateWithDefault('cloud.documentsFailed', 'Some data could not be synced'),
            );
        }
    }

    private getSyncWarningsError(): Error {
        const errors = [...Object.values(this.failedDocuments), ...Object.values(this.failedFiles)].flat();
        const message = [
            this.getFailedUrlsMessage(Object.keys(this.failedDocuments), 'document', 'documents'),
            this.getFailedUrlsMessage(Object.keys(this.failedFiles), 'file', 'files'),
        ]
            .filter(Boolean)
            .join('\n\n');

        return new Error(message, {
            cause: errors.length === 1 ? errors[0] : new AggregateError(errors, `${errors.length} errors during sync.`),
        });
    }

    private getFailedUrlsMessage(urls: string[], singular: string, plural: string): string | null {
        if (urls.length === 0) {
            return null;
        }

        const resource = urls.length === 1 ? singular : plural;

        return [`The following ${resource} failed to sync:`, '', ...urls.map((url) => `- ${url}`)].join('\n');
    }

    private async startOrResumeSyncSetup(): Promise<void> {
        await this.requireSyncSession().setup({ containerUrls: this.setupContainerUrls ?? undefined });
    }

    private async trackFirstSyncSetup(): Promise<void> {
        if (this.setupOngoing) {
            return;
        }

        this.setupOngoing = true;

        await Events.emit('cloud:setup-started');
    }

    private async completeSetup(): Promise<void> {
        if (!this.setupOngoing) {
            return;
        }

        this.setState({ setupOngoing: false, setupStopped: false, setupContainerUrls: null, setupError: null });

        await Events.emit('cloud:setup-completed');
    }

    private resumesSetup(): boolean {
        return this.setupOngoing && !this.setupStopped;
    }

    private isSessionOnline(): boolean {
        return Boolean(Sync.session?.online);
    }

    private cancelJobIfSetupStopped(job: SyncJob | null): void {
        if (!this.setupStopped || !job) {
            return;
        }

        void job.cancel();
    }

    private getCloudStatus(): TCloudStatus {
        const session = Sync.session;

        if (!session?.connected) {
            return CloudStatus.Disconnected;
        }

        if (session.syncing) {
            return CloudStatus.Syncing;
        }

        return session.online ? CloudStatus.Online : CloudStatus.Offline;
    }

    private normalizeContainerUrls(containerUrls: SetupContainerUrls): SetupContainerUrls {
        return Object.fromEntries(
            Object.entries(containerUrls).flatMap(([modelName, url]) => {
                const trimmed = url.trim();

                return trimmed ? [[modelName, trimmed.endsWith('/') ? trimmed : `${trimmed}/`]] : [];
            }),
        );
    }

    private getRegisteredFiles(modelClass: ModelConstructor): CloudFiles | undefined {
        const registration = getCloudRegistration(modelClass);

        return typeof registration === 'object' ? registration.files : undefined;
    }

    private requireSyncSession(): SyncSession {
        return required(Sync.session, "Cloud isn't connected, log in first");
    }

    private syncOnStartup(): boolean {
        if (hasLocationQueryParameter('startupSync')) {
            return parseBoolean(getLocationQueryParameter('startupSync'));
        }

        return this.startupSync;
    }

    private normalizeCloudFiles(files: CloudFiles | undefined): SyncFilesConfig[] {
        if (!files) {
            return [];
        }

        if (files === true) {
            return [{ strategy: FilesSyncStrategies.Container }];
        }

        if (typeof files === 'string') {
            return [{ strategy: files }];
        }

        return (isArray(files) ? files : [files]).map((config) => ({
            ...config,
            strategy: config.strategy ?? (config.fields ? FilesSyncStrategies.Document : FilesSyncStrategies.Container),
        }));
    }

    private async trackModels(): Promise<void> {
        for (const modelClass of getBootedModels().values()) {
            if (isCoreModel(modelClass)) {
                continue;
            }

            await this.track(modelClass, { register: getCloudRegistration(modelClass) });
        }
    }

    private async refreshTrackedModels(): Promise<void> {
        for (const modelClass of getBootedModels().values()) {
            if (isCoreModel(modelClass) || getCloudRegistration(modelClass) === false) {
                continue;
            }

            await refreshTrackedModels(modelClass);
        }
    }
}

export default facade(CloudService);

declare module '@aerogel/core' {
    export interface EventsPayload {
        'cloud:ready': void;
        'cloud:setup-started': void;
        'cloud:setup-completed': void;
        'cloud:sync-started': void;
        'cloud:sync-completed': SyncCompletedPayload;
        'cloud:sync-document-failed': DocumentFailedEvent;
        'cloud:sync-file-failed': FileFailedEvent;
    }
}

declare module 'soukai-bis' {
    // oxlint-disable-next-line typescript/no-shadow
    namespace Model {
        export const cloud: CloudRegistration;
    }
}
