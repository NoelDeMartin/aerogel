import { resolveMigrationModules, runMigrations } from '@aerogel/core/bootstrap/migrations';
import type {
    ResolvableUpgradeMigrations,
    UpgradeEvent,
    UpgradeMigrationModules,
    UpgradeMigrations,
} from '@aerogel/core/bootstrap/migrations';
import type { AerogelOptions } from '@aerogel/core/bootstrap/options';
import directives from '@aerogel/core/directives';
import errors, { Errors } from '@aerogel/core/errors';
import { queueStartupError } from '@aerogel/core/errors/internal';
import lang from '@aerogel/core/lang';
import { installPlugins, registerPlugins } from '@aerogel/core/plugins';
import services, { bootAppServices, registerFakeService } from '@aerogel/core/services';
import App from '@aerogel/core/services/App';
import AppFake from '@aerogel/core/services/App.fake';
import Browser from '@aerogel/core/services/Browser';
import BrowserFake from '@aerogel/core/services/Browser.fake';
import Events from '@aerogel/core/services/Events';
import testing from '@aerogel/core/testing';
import ui from '@aerogel/core/ui';
import { setupEnv } from '@aerogel/core/utils/env';
import { InMemoryStorageService, Storage, arrayFilter, isDevelopment } from '@noeldemartin/utils';
import appMigrations from 'virtual:aerogel-migrations';
import { createApp } from 'vue';
import type { App as AppInstance, Component } from 'vue';

interface PendingUpgrade {
    event: UpgradeEvent;
    migrations: ResolvableUpgradeMigrations[];
}

function getMigrations(options: AerogelOptions): ResolvableUpgradeMigrations[] {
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

async function prepareUpgrades(options: AerogelOptions): Promise<PendingUpgrade | null> {
    const version = App.version;

    if (!version || version === '?') {
        return null;
    }

    if (App.lastVersion === version) {
        if (App.migratedVersion !== null) {
            App.setState('migratedVersion', null);
        }

        return null;
    }

    try {
        const previousVersion = App.lastVersion ?? (await options.resolvePreviousVersion?.()) ?? null;

        if (!previousVersion || previousVersion === version) {
            App.setState({ lastVersion: version, migratedVersion: null });

            return null;
        }

        if (App.lastVersion === null) {
            App.setState('lastVersion', previousVersion);
        }

        const event: UpgradeEvent = { previousVersion, version };
        const migrations = getMigrations(options);

        await runMigrations(event, migrations, {
            phase: 'pre-install',
            resumeFrom: App.migratedVersion,
        });

        return { event, migrations };
    } catch (error) {
        await Errors.report(error);

        return null;
    }
}

async function finishUpgrades(upgrade: PendingUpgrade | null): Promise<void> {
    if (!upgrade) {
        return;
    }

    try {
        await runMigrations(upgrade.event, upgrade.migrations, {
            phase: 'post-install',
            resumeFrom: App.migratedVersion,
            onVersionMigrated: (migratedVersion) => App.setState('migratedVersion', migratedVersion),
        });
        await Events.emit('upgrade', upgrade.event);

        App.setState({ lastVersion: upgrade.event.version, migratedVersion: null });
    } catch (error) {
        await Errors.report(error);
    }
}

export interface AerogelApp {
    app: AppInstance;
    options: AerogelOptions;
}

export async function bootstrapApplication(app: AppInstance, options: AerogelOptions = {}): Promise<void> {
    const corePlugins = [testing, directives, errors, lang, services, ui];
    const userPlugins = options.plugins ?? [];

    registerFakeService(App, AppFake);
    registerFakeService(Browser, BrowserFake);
    registerFakeService(Storage, { reset: () => new InMemoryStorageService() });

    App.instance = app;

    registerPlugins([...corePlugins, ...userPlugins]);

    await installPlugins(corePlugins, app, options);

    const pendingUpgrade = await prepareUpgrades(options);

    await Promise.all([bootAppServices(app, options), installPlugins(userPlugins, app, options)]);
    await options.install?.(app);
    await finishUpgrades(pendingUpgrade);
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
