import { Errors } from '@aerogel/core';
import LocalFirst from '@aerogel/plugin-local-first/services/LocalFirst';
import type { CustomSync, CustomSyncStatus } from '@aerogel/plugin-local-first/services/LocalFirst';
import { computed } from 'vue';
import type { ComputedRef } from 'vue';

interface ActiveCustomSync {
    sync: CustomSync;
    status: CustomSyncStatus;
}

async function settleAll(syncs: ActiveCustomSync[], operation: (sync: CustomSync) => unknown): Promise<void> {
    const results = await Promise.allSettled(syncs.map(async ({ sync }) => operation(sync)));

    for (const result of results) {
        if (result.status === 'rejected') {
            void Errors.report(result.reason);
        }
    }
}

export interface CustomSyncs {
    statuses: ComputedRef<CustomSyncStatus[]>;
    running: ComputedRef<boolean>;
    pause(): Promise<void>;
    resume(): Promise<void>;
    stop(): Promise<void>;
}

export function useCustomSyncs(): CustomSyncs {
    const activeSyncs = computed(() =>
        LocalFirst.customSyncs.flatMap((sync): ActiveCustomSync[] => {
            const status = sync.status.value;

            return status ? [{ sync, status }] : [];
        }),
    );

    return {
        statuses: computed(() => activeSyncs.value.map(({ status }) => status)),
        running: computed(() => activeSyncs.value.some(({ status }) => !status.paused)),
        pause: () => settleAll(activeSyncs.value, (sync) => sync.pause()),
        resume: () =>
            settleAll(
                activeSyncs.value.filter(({ status }) => status.paused),
                (sync) => sync.resume(),
            ),
        stop: () => settleAll(activeSyncs.value, (sync) => sync.stop()),
    };
}
