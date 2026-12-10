import { syncSessionState } from '@aerogel/reactivity/internals/sync';
import type { ModelContainerUrls, SyncFailures, SyncJob, SyncSetupState, SyncSource } from 'soukai-bis';
import { shallowReadonly } from 'vue';

export interface SyncSessionState extends SyncFailures {
    connected: boolean;
    online: boolean;
    syncing: boolean;
    error: unknown;
    setupState: SyncSetupState | null;
    activeJob: SyncJob | null;
    containerUrls: Record<string, ModelContainerUrls>;
    sources: SyncSource[];
}

export function useSyncSession(): Readonly<SyncSessionState> {
    return shallowReadonly(syncSessionState);
}
