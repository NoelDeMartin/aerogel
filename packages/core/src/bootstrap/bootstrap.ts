import { resolveMigrationModules, runMigrations } from '@aerogel/core/bootstrap/migrations';
import type { UpgradeEvent, UpgradeMigrationModules, UpgradeMigrations } from '@aerogel/core/bootstrap/migrations';
import type { AerogelOptions } from '@aerogel/core/bootstrap/options';
import directives from '@aerogel/core/directives';
import errors, { Errors } from '@aerogel/core/errors';
import { queueStartupError } from '@aerogel/core/errors/internal';
import lang from '@aerogel/core/lang';
import { installPlugins } from '@aerogel/core/plugins';
import services, { registerFakeService } from '@aerogel/core/services';
import App from '@aerogel/core/services/App';
import AppFake from '@aerogel/core/services/App.fake';
import Events from '@aerogel/core/services/Events';
import testing from '@aerogel/core/testing';
import ui from '@aerogel/core/ui';
import { setupEnv } from '@aerogel/core/utils/env';
import { InMemoryStorageService, Storage, arrayFilter, isDevelopment } from '@noeldemartin/utils';
import appMigrations from 'virtual:aerogel-migrations';
import { createApp } from 'vue';
import type { App as AppInstance, Component } from 'vue';

function getMigrations(options: AerogelOptions): UpgradeMigrations[] {
    const moduleFiles: UpgradeMigrationModules = {};
    const appFiles: UpgradeMigrationModules = {};

    for (const [fileName, loader] of Object.entries(appMigrations)) {
        if (fileName.includes('/modules/')) {
            moduleFiles[fileName] = loader;
        } else {
            appFiles[fileName] = loader;
        }
    }

    return arrayFilter([
        ...resolveMigrationModules(moduleFiles),
        ...(options.modules ?? []).map((module) => module.migrations),
        ...resolveMigrationModules(appFiles),
        options.migrations,
    ]);
}

async function runUpgrades(options: AerogelOptions): Promise<void> {
    const version = App.version;

    if (!version || version === '?') {
        return;
    }

    if (App.lastVersion === version) {
        if (App.migratedVersion !== null) {
            App.setState('migratedVersion', null);
        }

        return;
    }

    try {
        const previousVersion = App.lastVersion ?? (await options.resolvePreviousVersion?.()) ?? null;

        if (!previousVersion || previousVersion === version) {
            App.setState({ lastVersion: version, migratedVersion: null });

            return;
        }

        if (App.lastVersion === null) {
            App.setState('lastVersion', previousVersion);
        }

        const event: UpgradeEvent = { previousVersion, version };

        await runMigrations(event, getMigrations(options), {
            resumeFrom: App.migratedVersion,
            onVersionMigrated: (migratedVersion) => App.setState('migratedVersion', migratedVersion),
        });
        await Events.emit('upgrade', event);

        App.setState({ lastVersion: version, migratedVersion: null });
    } catch (error) {
        await Errors.report(error);
    }
}

export interface AerogelApp {
    app: AppInstance;
    options: AerogelOptions;
}

export async function bootstrapApplication(app: AppInstance, options: AerogelOptions = {}): Promise<void> {
    const plugins = [testing, directives, errors, lang, services, ui, ...(options.plugins ?? [])];

    registerFakeService(App, AppFake);
    registerFakeService(Storage, { reset: () => new InMemoryStorageService() });

    App.instance = app;

    await installPlugins(plugins, app, options);
    await options.install?.(app);
    await runUpgrades(options);
    await Events.emit('application-ready');
}

export async function bootstrap(rootComponent: Component, options: AerogelOptions = {}): Promise<AerogelApp> {
    const app = createApp(rootComponent);

    if (isDevelopment() && !globalThis.__aerogelStorybook__) {
        globalThis.$aerogel = app;
    }

    if (options.env) {
        try {
            setupEnv(options.env);
        } catch (error) {
            queueStartupError(error);
        }
    }

    await bootstrapApplication(app, options);

    if (globalThis.__aerogelStorybook__) {
        return { app, options };
    }

    app.mount('#app');
    app._container?.classList.remove('loading');

    await Events.emit('application-mounted');

    return { app, options };
}

declare global {
    var $aerogel: AppInstance | undefined; // oxlint-disable-line no-var
    var __aerogelStorybook__: boolean | undefined; // oxlint-disable-line no-var
}

declare module '@aerogel/core/modules' {
    export interface AerogelModule {
        migrations?: UpgradeMigrations;
    }
}

declare module '@aerogel/core/services/Events' {
    export interface EventsPayload {
        'application-ready': void;
        'application-mounted': void;
        upgrade: UpgradeEvent;
    }
}
