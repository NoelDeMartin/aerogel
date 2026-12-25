import { App, UI, bootServices, registerFakeService } from '@aerogel/core';
import type { Plugin } from '@aerogel/core';
import LocalFirst from '@aerogel/plugin-local-first/services/LocalFirst';
import type { ConflictHandler, CustomSync } from '@aerogel/plugin-local-first/services/LocalFirst';
import LocalFirstFake from '@aerogel/plugin-local-first/services/LocalFirst.fake';

import settings from './components/settings';
import SyncSetup from './components/SyncSetup.vue';

const services = { $localFirst: LocalFirst };

export { LocalFirst, LocalFirstFake };
export * from './components';
export * from './services/LocalFirst';
export * from './services/LocalFirst.fake';

export interface Options {
    maxErrors?: number;
    maxExternalErrors?: number;
    handleConflict?: ConflictHandler;
    syncs?: CustomSync[];
    syncWorker?: boolean;
}

export type LocalFirstServices = typeof services;

export default function localFirst(options: Options = {}): Plugin {
    return {
        name: '@aerogel/local-first',
        async install(app) {
            registerFakeService(LocalFirst, LocalFirstFake);

            if (!globalThis.__aerogelStorybook__ && !UI.hasComponent('sync-setup')) {
                UI.registerComponent('sync-setup', SyncSetup);
            }

            settings.forEach((setting) => App.addSetting(setting));

            LocalFirst.conflictHandler = options.handleConflict ?? null;
            LocalFirst.customSyncs = options.syncs ?? [];
            LocalFirst.maxErrors = options.maxErrors;
            LocalFirst.maxExternalErrors = options.maxExternalErrors;
            LocalFirst.syncWorkerEnabled = options.syncWorker ?? true;

            await bootServices(app, services);
        },
    };
}

declare module '@aerogel/core' {
    interface Services extends LocalFirstServices {}
}
