import { Errors, defineServiceState } from '@aerogel/core';
import type { ErrorSource } from '@aerogel/core';
import { arrayFilter } from '@noeldemartin/utils';
import type { Nullable } from '@noeldemartin/utils';
import { restoreExternalSource, serializeExternalSource } from 'soukai-bis';
import type {
    ExternalSource,
    FilesSyncStrategy,
    ModelContainerUrls,
    SerializedExternalSource,
    SetupContainerUrls,
    SyncJob,
    SyncSetupState,
} from 'soukai-bis';

function restoreExternalSourceOrReport(source: SerializedExternalSource): ExternalSource | null {
    try {
        return restoreExternalSource(source);
    } catch (error) {
        void Errors.report(error);

        return null;
    }
}

export const CloudStatus = {
    Disconnected: 'disconnected',
    Offline: 'offline',
    Online: 'online',
    Syncing: 'syncing',
} as const;

export interface CloudFilesConfig {
    strategy?: FilesSyncStrategy;
    fields?: string[];
    availableOffline?: boolean;
}

export type CloudFiles = boolean | FilesSyncStrategy | CloudFilesConfig | CloudFilesConfig[];

export type TCloudStatus = (typeof CloudStatus)[keyof typeof CloudStatus];

export default defineServiceState({
    name: 'cloud',
    persist: [
        'setupState',
        'containerUrls',
        'externalSources',
        'pollingEnabled',
        'pollingMinutes',
        'setupOngoing',
        'setupStopped',
        'setupDismissed',
        'setupContainerUrls',
        'startupSync',
    ],
    initialState: () => ({
        autoPush: true,
        localChangesCount: 0,
        containerUrls: {} as Record<string, ModelContainerUrls>,
        externalSources: [] as ExternalSource[],
        failedDocuments: {} as Record<string, unknown[]>,
        failedFiles: {} as Record<string, unknown[]>,
        failedExternalDocuments: {} as Record<string, unknown[]>,
        failedExternalFiles: {} as Record<string, unknown[]>,
        pollingEnabled: true,
        pollingMinutes: 10,
        setupState: null as Nullable<SyncSetupState>,
        setupOngoing: false,
        setupStopped: false,
        setupDismissed: false,
        setupError: null as Nullable<ErrorSource>,
        setupRunning: false,
        setupContainerUrls: null as Nullable<SetupContainerUrls>,
        startupSync: true,
        status: CloudStatus.Disconnected as TCloudStatus,
        syncError: null as Nullable<ErrorSource>,
        syncJob: null as Nullable<SyncJob>,
    }),
    computed: {
        ready: ({ setupState }) => !!setupState,
        disconnected: ({ status }) => status === CloudStatus.Disconnected,
        online: ({ status }) => status === CloudStatus.Online,
        offline: ({ status }) => status === CloudStatus.Offline,
        syncing: ({ status }) => status === CloudStatus.Syncing,
        dirty: ({ localChangesCount }) => localChangesCount > 0,
        hasSyncWarnings: ({ failedDocuments, failedFiles }) =>
            Object.keys(failedDocuments).length > 0 || Object.keys(failedFiles).length > 0,
        hasExternalSyncWarnings: ({ failedExternalDocuments, failedExternalFiles }) =>
            Object.keys(failedExternalDocuments).length > 0 || Object.keys(failedExternalFiles).length > 0,
        setupPending: ({ status, setupState, setupOngoing, setupDismissed }) =>
            status !== CloudStatus.Disconnected && !setupState && !setupOngoing && !setupDismissed,
    },
    serialize: ({ externalSources, ...state }) => ({
        ...state,
        ...(externalSources && { externalSources: externalSources.map(serializeExternalSource) }),
    }),
    restore: ({ externalSources, ...state }) => ({
        ...state,
        ...(externalSources && { externalSources: arrayFilter(externalSources.map(restoreExternalSourceOrReport)) }),
    }),
});
