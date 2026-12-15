import { listenSyncSession, syncSessionState } from '@aerogel/reactivity/internals/sync';
import { computed } from 'vue';
import type { ComputedRef, Ref } from 'vue';

export interface UseLocalChangesResult {
    count: Readonly<Ref<number>>;
    dirty: ComputedRef<boolean>;
}

export function useLocalChanges(): UseLocalChangesResult {
    listenSyncSession();

    return {
        count: computed(() => syncSessionState.localChangesCount),
        dirty: computed(() => syncSessionState.localChangesCount > 0),
    };
}
