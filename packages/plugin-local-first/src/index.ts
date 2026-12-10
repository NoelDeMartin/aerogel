import { App, UI, bootServices, registerFakeService } from '@aerogel/core';
import type { Plugin } from '@aerogel/core';
import Cloud from '@aerogel/plugin-local-first/services/Cloud';
import type { ConflictHandler } from '@aerogel/plugin-local-first/services/Cloud';
import CloudFake from '@aerogel/plugin-local-first/services/Cloud.fake';

import CloudSetup from './components/CloudSetup.vue';
import settings from './components/settings';

const services = { $cloud: Cloud };

export { Cloud, CloudFake };
export * from './components';
export * from './services/Cloud';
export * from './services/Cloud.fake';
export * from './utils';

export interface Options {
    maxErrors?: number;
    maxExternalErrors?: number;
    handleConflict?: ConflictHandler;
}

export type LocalFirstServices = typeof services;

export default function localFirst(options: Options = {}): Plugin {
    return {
        name: '@aerogel/local-first',
        async install(app) {
            registerFakeService(Cloud, CloudFake);

            if (!globalThis.__aerogelStorybook__ && !UI.hasComponent('cloud-setup')) {
                UI.registerComponent('cloud-setup', CloudSetup);
            }

            settings.forEach((setting) => App.addSetting(setting));

            Cloud.conflictHandler = options.handleConflict ?? null;
            Cloud.maxErrors = options.maxErrors;
            Cloud.maxExternalErrors = options.maxExternalErrors;

            await bootServices(app, services);
        },
    };
}

declare module '@aerogel/core' {
    interface Services extends LocalFirstServices {}
}
