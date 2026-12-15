import { objectOnly } from '@noeldemartin/utils';
import { Sync, SyncStatuses } from 'soukai-bis';
import type { SyncSession, SyncState } from 'soukai-bis';
import { shallowReactive } from 'vue';

export const syncSessionState = shallowReactive(initialSyncState());

const SYNC_STATE_KEYS: (keyof SyncState)[] = [
    'connected',
    'online',
    'syncing',
    'status',
    'localChangesCount',
    'error',
    'failedDocuments',
    'failedFiles',
    'setupPhase',
    'setupPaused',
    'setupContainerUrls',
    'setupRunning',
    'setupError',
    'activeJob',
    'containerUrls',
    'sources',
];

let stopListening: (() => void) | null = null;

function initialSyncState(): SyncState {
    return {
        connected: false,
        online: false,
        syncing: false,
        status: SyncStatuses.Disconnected,
        localChangesCount: 0,
        error: null,
        failedDocuments: {},
        failedFiles: {},
        setupPhase: null,
        setupPaused: false,
        setupContainerUrls: null,
        setupRunning: false,
        setupError: null,
        activeJob: null,
        containerUrls: {},
        sources: [],
    };
}

function getSyncState(session: SyncSession | null): SyncState {
    return {
        connected: session?.connected ?? false,
        online: session?.online ?? false,
        syncing: session?.syncing ?? false,
        status: session?.status ?? SyncStatuses.Disconnected,
        localChangesCount: Sync.localChangesCount,
        error: session?.error ?? null,
        failedDocuments: session?.failedDocuments ?? {},
        failedFiles: session?.failedFiles ?? {},
        activeJob: session?.activeJob ?? null,
        setupPhase: Sync.setupPhase,
        setupPaused: Sync.setupPaused,
        setupContainerUrls: Sync.setupContainerUrls,
        setupRunning: Sync.setupRunning,
        setupError: Sync.setupError,
        containerUrls: Sync.containerUrls,
        sources: Sync.sources,
    };
}

export function listenSyncSession(): void {
    stopListening ??= Sync.listeners.add({
        onSessionStarted: (session) => Object.assign(syncSessionState, getSyncState(session)),
        onUpdated: (changes) => Object.assign(syncSessionState, objectOnly(changes, SYNC_STATE_KEYS)),
        onSessionEnded: () => Object.assign(syncSessionState, getSyncState(null)),
    });

    Object.assign(syncSessionState, getSyncState(Sync.session));
}

export function resetSyncSession(): void {
    stopListening?.();

    stopListening = null;

    Object.assign(syncSessionState, initialSyncState());
}
