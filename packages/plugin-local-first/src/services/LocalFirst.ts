import {
    App,
    Browser,
    Errors,
    EventListenerPriorities,
    Events,
    NetworkCache,
    UI,
    appNamespace,
    translateWithDefault,
} from '@aerogel/core';
import type { ButtonVariant, ErrorSource } from '@aerogel/core';
import FileConflictModal from '@aerogel/plugin-local-first/components/FileConflictModal.vue';
import ResourceConflictModal from '@aerogel/plugin-local-first/components/ResourceConflictModal.vue';
import SyncWorker from '@aerogel/plugin-local-first/workers/SyncWorker';
import { Solid, fileResponse } from '@aerogel/plugin-solid';
import { bootSync, refreshTrackedModels } from '@aerogel/reactivity';
import {
    PromisedValue,
    after,
    facade,
    getLocationQueryParameter,
    hasLocationQueryParameter,
    isInstanceOf,
    isTesting,
    objectOnly,
    parseBoolean,
    required,
    silenced,
} from '@noeldemartin/utils';
import type { Nullable } from '@noeldemartin/utils';
import {
    BrowserNetworkConnectionManager,
    IndexedDBEngine,
    Sync,
    SyncSetupStatuses,
    SyncStatuses,
    getEngine,
    isFileConflict,
} from 'soukai-bis';
import type {
    DocumentFailedEvent,
    FileConflict,
    FileConflictResolution,
    FileFailedEvent,
    FilePushedEvent,
    ModelConstructor,
    NetworkConnectionManager,
    ResourceConflict,
    ResourceConflictResolution,
    SetupContainerUrls,
    SetupOptions,
    SyncCompletedEvent,
    SyncConflict,
    SyncConflictResolution,
    SyncFailuresError,
    SyncJob,
    SyncSession,
    SyncSetupPhase,
    SyncSetupStatus,
    SyncSource,
    SyncState,
} from 'soukai-bis';
import { watch } from 'vue';
import type { Ref } from 'vue';

import Service, { isSetupPhaseOngoing, isSetupPhaseReady } from './LocalFirst.state';

export type ConflictPrompt = ResourceConflictPrompt | FileConflictPrompt;
export type ConflictHandlerResult = SyncConflictResolution | ConflictPrompt | undefined;
export type ConflictHandler = (conflict: SyncConflict) => ConflictHandlerResult | Promise<ConflictHandlerResult>;

export type LocalFirstSetupStatus = SyncSetupStatus | 'reconnecting';

export interface SyncOptions {
    refreshUserProfile?: boolean;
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

export interface CustomSyncStatus {
    label: string;
    details?: string;
    progress: number;
    paused?: boolean;
}

export interface CustomSyncOption {
    langKey: string;
    enabled: Ref<boolean>;
}

export interface CustomSync {
    status: Readonly<Ref<CustomSyncStatus | null>>;
    pause(): unknown;
    resume(): unknown;
    stop(): unknown;
    advancedOption?: CustomSyncOption;
}

export class LocalFirstService extends Service {
    public customSyncs: CustomSync[] = [];
    public conflictHandler: ConflictHandler | null = null;
    public maxErrors?: number;
    public maxExternalErrors?: number;
    public syncWorkerEnabled = true;
    private syncStartedAt: number | null = null;
    private syncRequest: symbol | null = null;
    private pendingPause: PromisedValue<SyncJob | null> | null = null;
    private setupScreenLockAcquired = false;

    public async setup(options: SetupOptions = {}): Promise<void> {
        this.setupDismissed = false;
        this.syncPaused = false;

        await silenced(this.requireSyncSession().setup(options));
    }

    public get setupStatus(): LocalFirstSetupStatus {
        return this.setupOngoing && Solid.loginOngoing ? 'reconnecting' : this.syncSetupStatus;
    }

    public async pauseSetup(): Promise<void> {
        await Sync.pauseSetup();
    }

    public async getDefaultSetupContainerUrls(): Promise<SetupContainerUrls> {
        return this.requireSyncSession().getDefaultSetupContainerUrls();
    }

    public dismissSetup(): void {
        this.setupDismissed = true;
    }

    public async sync(options: SyncOptions = {}): Promise<void> {
        if (!Solid.isLoggedIn()) {
            return;
        }

        const request = (this.syncRequest = Symbol('sync'));

        this.syncPaused = false;
        this.updateStatus();

        try {
            if (options.refreshUserProfile) {
                await Solid.refreshUserProfile();
            }

            if (this.syncRequest !== request) {
                return;
            }

            await Sync.session?.synchronize();
        } finally {
            if (this.syncRequest === request) {
                this.syncRequest = null;
                this.updateStatus();
            }
        }

        if (isTesting() && this.syncError) {
            throw this.syncError;
        }
    }

    public async pauseSync(): Promise<void> {
        this.syncRequest = null;
        this.syncPaused = true;
        this.updateStatus();

        let job = this.syncJob ?? (await this.waitForSyncJob());

        while (job) {
            await Promise.race([job.cancel(), silenced(job.completed)]);

            if (job.cancelled) {
                return;
            }

            job = await this.waitForSyncJob();
        }
    }

    public deferSync(): void {
        Sync.deferSync();
    }

    public resumeSync(): Promise<void> {
        return Sync.resumeSync();
    }

    public withDeferredSync<T>(operation: () => Promise<T> | T): Promise<T> {
        return Sync.withDeferredSync(operation);
    }

    public addSource(source: SyncSource): Promise<void> {
        return Sync.addSource(source);
    }

    public hasSource(source: SyncSource): boolean {
        return Sync.hasSource(source);
    }

    public isInSource(url: string): boolean {
        return Sync.isInSource(url);
    }

    public removeSource(source: SyncSource): Promise<void> {
        return Sync.removeSource(source);
    }

    public requireRemoteContainerUrl(modelClass: ModelConstructor): string {
        return this.requireSyncSession().requireRemoteContainerUrl(modelClass);
    }

    protected override async boot(): Promise<void> {
        await Solid.booted;
        await this.bootSync();

        Solid.isLoggedIn() && (await this.login());

        watch(
            () => Solid.session?.user,
            (user) => !user && this.disconnect(),
            { flush: 'sync' },
        );

        this.watchSyncSettings();

        Events.on('auth:login', () => this.login());
        Events.on('auth:before-logout', () => this.beforeLogout());
        Events.on('auth:logout', () => this.logout());
        Events.on('auth:after-logout', () => this.refreshTrackedModels());
        Events.on('purge-storage', { priority: EventListenerPriorities.Low }, () => this.refreshTrackedModels());
        Events.on('purge-storage', { priority: EventListenerPriorities.Low }, () => Sync.refreshLocalChanges());
        Events.once('application-mounted', () => this.onApplicationMounted());
    }

    protected watchSyncSettings(): void {
        watch(
            () => this.autoPush && !this.syncPaused,
            (autoPush) => Sync.session?.setAutoPush(autoPush),
            { flush: 'sync' },
        );

        watch(
            () => this.autoPushDelay,
            (autoPushDelay) => Sync.session?.setAutoPushDelay(autoPushDelay),
            { flush: 'sync' },
        );

        watch(
            () => this.getPollingInterval(),
            (pollingInterval) => Sync.session?.setPollingInterval(pollingInterval),
            { flush: 'sync' },
        );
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
        await Solid.sessionRestored;

        if (this.setupOngoing) {
            Sync.session && (await silenced(Sync.session.resumeSetup()));

            return;
        }

        if (!this.syncOnStartup()) {
            return;
        }

        await this.sync();
    }

    protected async login(): Promise<void> {
        await this.disconnect();

        this.syncPaused = false;

        await Sync.connect({
            networkConnectionManager: this.createNetworkConnectionManager(),
            autoPush: this.autoPush,
            autoPushDelay: this.autoPushDelay,
            pollingInterval: this.getPollingInterval(),
            resumeSetupOnConnect: App.isMounted(),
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
            onDocumentFailed: (event) => Events.emit('sync:document-failed', event),
            onFileFailed: (event) => Events.emit('sync:file-failed', event),
            onFilePushed: this.onSyncFilePushed.bind(this),
            onFileUpdated: this.onSyncFileUpdated.bind(this),
        });
    }

    protected async bootSync(): Promise<void> {
        await bootSync({
            jobRunner: this.shouldUseSyncWorker() ? new SyncWorker(appNamespace()) : undefined,
            storageProvider: {
                getState: () => ({
                    setupPhase: this.setupPhase ?? null,
                    setupPaused: this.setupPaused,
                    setupContainerUrls: this.setupContainerUrls ?? null,
                    containerUrls: this.containerUrls,
                    sources: this.sources,
                }),
                setState: async (state) => {
                    const previousSetupPhase = this.setupPhase ?? null;

                    this.setState(state);

                    if (this.syncStartedAt === null) {
                        this.syncSetupStatus = Sync.setupStatus;
                    }

                    if ('setupPhase' in state) {
                        await this.onSetupPhaseChange(state.setupPhase ?? null, previousSetupPhase);
                    }
                },
            },
        });

        this.localChangesCount = Sync.localChangesCount;
        this.syncSetupStatus = Sync.setupStatus;

        const stopListeningSync = Sync.listeners.add({
            onUpdated: ({ localChangesCount }) => {
                if (localChangesCount !== undefined) {
                    this.localChangesCount = localChangesCount;
                }
            },
        });

        this.onDestroy(stopListeningSync);
    }

    protected async beforeLogout(): Promise<void> {
        await this.disconnect({ reset: true });
    }

    protected logout(): void {
        this.setState(this.getInitialState());
    }

    private async disconnect(options: { reset?: boolean } = {}): Promise<void> {
        this.syncRequest = null;

        await Sync.session?.disconnect(options);

        this.updateStatus();
    }

    private async onSyncUpdated(changes: Partial<SyncState>): Promise<void> {
        if (changes.activeJob !== undefined) {
            this.syncJob = changes.activeJob;
        }

        if (changes.activeJob || changes.syncing === false) {
            this.resolvePendingPause(changes.activeJob ?? null);
        }

        if ('error' in changes) {
            this.syncError = changes.error as Nullable<ErrorSource>;
        }

        if ('setupError' in changes) {
            this.setupError = changes.setupError as Nullable<ErrorSource>;
        }

        if (changes.setupRunning !== undefined && changes.setupRunning !== this.setupRunning) {
            this.updateSetupRunning(changes.setupRunning);
        }

        this.setState(objectOnly(changes, ['failedDocuments', 'failedFiles']));

        this.updateStatus();
    }

    private updateStatus(): void {
        const syncing = this.syncRequest !== null || (this.syncStartedAt !== null && !this.syncPaused);

        this.status = syncing ? SyncStatuses.Syncing : Sync.status;

        if (this.syncStartedAt === null) {
            this.syncSetupStatus = Sync.setupStatus;
        }
    }

    private async waitForSyncJob(): Promise<SyncJob | null> {
        if (!Sync.session?.syncing) {
            return null;
        }

        this.pendingPause ??= new PromisedValue();

        return this.pendingPause;
    }

    private resolvePendingPause(job: SyncJob | null): void {
        if (!this.pendingPause) {
            return;
        }

        void job?.cancel();

        this.pendingPause.resolve(job);
        this.pendingPause = null;
    }

    private updateSetupRunning(setupRunning: boolean): void {
        this.setupRunning = setupRunning;

        if (setupRunning && !this.setupScreenLockAcquired) {
            this.setupScreenLockAcquired = true;
            Browser.acquireScreenLock();

            return;
        }

        if (!setupRunning && this.setupScreenLockAcquired) {
            this.setupScreenLockAcquired = false;
            Browser.releaseScreenLock();
        }
    }

    private async onSetupPhaseChange(
        setupPhase: SyncSetupPhase | null,
        previous: SyncSetupPhase | null,
    ): Promise<void> {
        if (setupPhase === previous) {
            return;
        }

        if (!isSetupPhaseOngoing(previous) && isSetupPhaseOngoing(setupPhase)) {
            await Events.emit('sync:setup-started');
        }

        if (!isSetupPhaseReady(previous) && isSetupPhaseReady(setupPhase)) {
            await Events.emit('sync:ready');
        }

        if (isSetupPhaseOngoing(previous) && setupPhase === 'completed') {
            await Events.emit('sync:setup-completed');
        }
    }

    private async onSyncStarted(): Promise<void> {
        const wasSyncing = this.syncStartedAt !== null;

        this.syncStartedAt = Date.now();
        this.updateStatus();

        if (this.setupOngoing) {
            this.syncSetupStatus = SyncSetupStatuses.Syncing;
        }

        if (!wasSyncing) {
            Browser.acquireScreenLock();
        }

        await Events.emit('sync:started');
    }

    private async onSyncCompleted({
        cancelled,
        error,
        registrationError,
        failures,
    }: SyncCompletedEvent): Promise<void> {
        const succeeded = !cancelled && !error;

        try {
            if (succeeded) {
                await this.reportSyncWarnings(registrationError, failures);
            }

            if (succeeded && !isTesting('unit') && this.syncStartedAt !== null) {
                await after({ milliseconds: Math.max(500, 1000 - (Date.now() - this.syncStartedAt)) });
            }
        } finally {
            const wasSyncing = this.syncStartedAt !== null;

            this.syncStartedAt = null;
            this.updateStatus();

            if (wasSyncing) {
                Browser.releaseScreenLock();
            }

            await Events.emit('sync:completed', { succeeded });
        }
    }

    private async onSyncFailed(error: unknown): Promise<void> {
        if (isTesting()) {
            return;
        }

        await Errors.report(error, translateWithDefault('localFirst.syncFailed', 'Sync failed'));
    }

    private async onSyncFilePushed({ url, blob }: FilePushedEvent): Promise<void> {
        await NetworkCache.store(url, fileResponse(blob));
    }

    private async onSyncFileUpdated(url: string): Promise<void> {
        await NetworkCache.delete(url);
        await Events.emit('solid:file-updated', { url });
    }

    private async reportSyncWarnings(registrationError: unknown, failures: SyncFailuresError | null): Promise<void> {
        if (registrationError) {
            await Errors.report(
                registrationError,
                translateWithDefault(
                    'localFirst.registrationFailed',
                    'Some data could not be registered in your Solid POD, other apps may not find it',
                ),
            );
        }

        if (failures) {
            await Errors.report(
                failures,
                translateWithDefault('localFirst.documentsFailed', 'Some data could not be synced'),
            );
        }
    }

    private createNetworkConnectionManager(): NetworkConnectionManager {
        const browserManager = new BrowserNetworkConnectionManager();

        if (!isTesting('e2e')) {
            return browserManager;
        }

        return {
            isOnline: () => true,
            listen: (listener) => browserManager.listen(listener),
        };
    }

    private getPollingInterval(): number | null {
        return this.pollingEnabled && !this.syncPaused ? this.pollingMinutes * 60 * 1000 : null;
    }

    private requireSyncSession(): SyncSession {
        return required(Sync.session, "Sync isn't connected, log in first");
    }

    private shouldUseSyncWorker(): boolean {
        if (typeof Worker === 'undefined' || isTesting('unit') || !isInstanceOf(getEngine(), IndexedDBEngine)) {
            return false;
        }

        if (hasLocationQueryParameter('syncWorker')) {
            return parseBoolean(getLocationQueryParameter('syncWorker'));
        }

        return this.syncWorkerEnabled;
    }

    private syncOnStartup(): boolean {
        if (hasLocationQueryParameter('startupSync')) {
            return parseBoolean(getLocationQueryParameter('startupSync'));
        }

        return this.startupSync;
    }

    private async refreshTrackedModels(): Promise<void> {
        for (const { model } of Sync.models) {
            await refreshTrackedModels(model);
        }
    }
}

export default facade(LocalFirstService);

declare module '@aerogel/core' {
    export interface EventsPayload {
        'sync:ready': void;
        'sync:setup-started': void;
        'sync:setup-completed': void;
        'sync:started': void;
        'sync:completed': SyncCompletedPayload;
        'sync:document-failed': DocumentFailedEvent;
        'sync:file-failed': FileFailedEvent;
    }
}
