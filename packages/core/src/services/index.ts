import type { AerogelOptions } from '@aerogel/core/bootstrap/options';
import { definePlugin } from '@aerogel/core/plugins';
import type { AppSetting } from '@aerogel/core/utils/settings';
import { isDevelopment, isTesting } from '@noeldemartin/utils';
import type { Facade } from '@noeldemartin/utils';
import type { App as AppInstance } from 'vue';

import App from './App';
import AppFake from './App.fake';
import AutoLinking from './AutoLinking';
import Browser from './Browser';
import BrowserFake from './Browser.fake';
import Cache from './Cache';
import Events from './Events';
import Keyboard from './Keyboard';
import NetworkCache from './NetworkCache';
import Service from './Service';
import settings from './settings';
import Storage from './Storage';
import { getPiniaStore } from './store';

export * from './App';
export * from './App.fake';
export * from './AutoLinking';
export * from './Browser';
export * from './Browser.fake';
export * from './Cache';
export * from './Events';
export * from './Keyboard';
export * from './NetworkCache';
export * from './registry';
export * from './Service';
export * from './store';
export * from './utils';

export { App, AppFake, AutoLinking, Browser, BrowserFake, Cache, Events, Keyboard, NetworkCache, Storage, Service };

const defaultServices = {
    $app: App,
    $autoLinking: AutoLinking,
    $browser: Browser,
    $cache: Cache,
    $events: Events,
    $keyboard: Keyboard,
    $networkCache: NetworkCache,
    $storage: Storage,
};

export type DefaultServices = typeof defaultServices;

export interface Services extends DefaultServices {}

export async function bootServices(app: AppInstance, services: Record<string, Service>): Promise<void> {
    Object.assign(app.config.globalProperties, services);

    await Promise.all(
        Object.entries(services).map(async ([name, service]) => {
            await service
                .launch()
                .catch((error) => app.config.errorHandler?.(error, null, `Failed launching ${name}.`));
        }),
    );

    if (isDevelopment() || isTesting()) {
        Object.assign(globalThis, services);
    }
}

export function registerFakeService<T extends object>(service: Facade<T>, fake: { reset(): T }): void {
    if (!globalThis.__aerogelStorybook__) {
        return;
    }

    service.setInstance(fake.reset());
}

export async function bootAppServices(app: AppInstance, options: AerogelOptions): Promise<void> {
    const moduleServices = (options.modules ?? []).reduce(
        (allServices, module) => Object.assign(allServices, module.services),
        {} as Record<string, Service>,
    );

    await bootServices(app, {
        ...moduleServices,
        ...options.services,
    });
}

export default definePlugin({
    async install(app, options) {
        const modules = options.modules ?? [];

        app.use(getPiniaStore());
        settings.forEach((setting) => App.addSetting(setting));
        modules.forEach((module) => module.settings?.forEach((setting) => App.addSetting(setting)));
        options.settings?.forEach((setting) => App.addSetting(setting));

        if (options.settingsFullscreenOnMobile !== undefined) {
            App.setSettingsFullscreenOnMobile(options.settingsFullscreenOnMobile);
        }

        await bootServices(app, defaultServices);
    },
});

declare module '@aerogel/core/bootstrap/options' {
    export interface AerogelOptions {
        services?: Record<string, Service>;
        settings?: AppSetting[];
        settingsFullscreenOnMobile?: boolean;
    }
}

declare module '@aerogel/core/modules' {
    export interface AerogelModule {
        services?: Record<string, Service>;
        settings?: AppSetting[];
    }
}

declare module 'vue' {
    interface ComponentCustomProperties extends Services {}
}
