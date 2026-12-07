import { syncSessionState } from '@aerogel/reactivity/internals/sync';
import type { ExternalSource, ModelContainerUrls, SyncJob, SyncSetupState } from 'soukai-bis';
import { shallowReadonly } from 'vue';

export interface SyncSessionState {
    connected: boolean;
    online: boolean;
    syncing: boolean;
    error: unknown;
    setupState: SyncSetupState | null;
    activeJob: SyncJob | null;
    containerUrls: Record<string, ModelContainerUrls>;
    externalSources: ExternalSource[];
}

export function useSyncSession(): Readonly<SyncSessionState> {
    return shallowReadonly(syncSessionState);
}
