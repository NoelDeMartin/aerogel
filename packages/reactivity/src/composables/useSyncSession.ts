import { syncSessionState } from '@aerogel/reactivity/internals/sync';
import type { SyncState } from 'soukai-bis';
import { shallowReadonly } from 'vue';

export type { SyncState } from 'soukai-bis';

export function useSyncSession(): Readonly<SyncState> {
    return shallowReadonly(syncSessionState);
}
