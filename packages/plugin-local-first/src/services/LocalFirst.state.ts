import { Errors, defineServiceState } from '@aerogel/core';
import type { ErrorSource } from '@aerogel/core';
import { arrayFilter } from '@noeldemartin/utils';
import type { Nullable } from '@noeldemartin/utils';
import { SyncSetupStatuses, SyncStatuses, restoreSyncSource, serializeSyncSource } from 'soukai-bis';
import type {
    ModelContainerUrls,
    SerializedSyncSource,
    SetupContainerUrls,
    SyncJob,
    SyncSetupPhase,
    SyncSetupStatus,
    SyncSource,
    SyncStatus,
} from 'soukai-bis';

function restoreSourceOrReport(source: SerializedSyncSource): SyncSource | null {
    try {
        return restoreSyncSource(source);
    } catch (error) {
        void Errors.report(error);

        return null;
    }
}

export function isSetupPhaseOngoing(setupPhase: Nullable<SyncSetupPhase>): boolean {
    return setupPhase === 'started' || setupPhase === 'migrated';
}

export function isSetupPhaseReady(setupPhase: Nullable<SyncSetupPhase>): boolean {
    return setupPhase === 'migrated' || setupPhase === 'completed';
}

export default defineServiceState({
    name: 'localFirst',
    persist: [
        'setupPhase',
        'setupPaused',
        'setupContainerUrls',
        'containerUrls',
        'sources',
        'pollingEnabled',
        'pollingMinutes',
        'setupDismissed',
        'startupSync',
    ],
    initialState: () => ({
        autoPush: true,
        autoPushDelay: 1000,
        localChangesCount: 0,
        containerUrls: {} as Record<string, ModelContainerUrls>,
        sources: [] as SyncSource[],
        failedDocuments: {} as Record<string, unknown[]>,
        failedFiles: {} as Record<string, unknown[]>,
        pollingEnabled: true,
        pollingMinutes: 10,
        setupPhase: null as Nullable<SyncSetupPhase>,
        setupPaused: false,
        setupDismissed: false,
        setupError: null as Nullable<ErrorSource>,
        setupRunning: false,
        setupContainerUrls: null as Nullable<SetupContainerUrls>,
        startupSync: true,
        status: SyncStatuses.Disconnected as SyncStatus,
        syncSetupStatus: SyncSetupStatuses.Pending as SyncSetupStatus,
        syncError: null as Nullable<ErrorSource>,
        syncJob: null as Nullable<SyncJob>,
        syncPaused: false,
    }),
    computed: {
        ready: ({ setupPhase }) => isSetupPhaseReady(setupPhase),
        setupOngoing: ({ setupPhase }) => isSetupPhaseOngoing(setupPhase),
        disconnected: ({ status }) => status === SyncStatuses.Disconnected,
        online: ({ status }) => status === SyncStatuses.Online,
        offline: ({ status }) => status === SyncStatuses.Offline,
        syncing: ({ status }) => status === SyncStatuses.Syncing,
        dirty: ({ localChangesCount }) => localChangesCount > 0,
        setupPending: ({ status, setupPhase, setupDismissed }) =>
            status !== SyncStatuses.Disconnected && !setupPhase && !setupDismissed,
    },
    serialize: ({ sources, ...state }) => ({
        ...state,
        ...(sources && { sources: sources.map(serializeSyncSource) }),
    }),
    restore: ({ sources, ...state }) => ({
        ...state,
        ...(sources && { sources: arrayFilter(sources.map(restoreSourceOrReport)) }),
    }),
});
