import type { ReactivityConfig } from '@aerogel/reactivity/lib/config';

export const config: ReactivityConfig = {
    reportError(error: unknown): unknown {
        // oxlint-disable-next-line no-console
        console.error(error);

        return;
    },
    computedModelsCache: null,
    createModelsWorker: null,
    indexedDBSnapshotsEnabled: true,
    syncRefreshInterval: 100,
};
