import { listenSyncSession } from '@aerogel/reactivity/internals/sync';
import { listenSync, refreshModelsAfterSyncBoot } from '@aerogel/reactivity/internals/tracking';
import { trackModels } from '@aerogel/reactivity/lib/tracking';
import { Sync, getSyncApplicationModels } from 'soukai-bis';
import type { SyncApplicationModel } from 'soukai-bis';

async function bootAndListen(options: SyncBootOptions): Promise<void> {
    await Sync.boot(options);

    trackSyncedModels(Sync.models);
    listenSync();
    listenSyncSession();
}

export type SyncBootOptions = Parameters<typeof Sync.boot>[0];

export function trackSyncedModels(models: SyncApplicationModel[] = getSyncApplicationModels()): void {
    for (const { model, registration } of models) {
        if (!registration) {
            continue;
        }

        trackModels(model);
    }
}

export async function bootSync(options: SyncBootOptions): Promise<void> {
    const boot = bootAndListen(options);

    refreshModelsAfterSyncBoot(boot);

    await boot;
}
