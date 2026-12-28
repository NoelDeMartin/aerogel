import {
    Cache,
    Errors,
    Events,
    UI,
    appNamespace,
    bootServices,
    registerErrorHandler,
    registerFakeService,
} from '@aerogel/core';
import type { Plugin } from '@aerogel/core';
import {
    authenticators as baseAuthenticators,
    getAuthenticator,
    registerAuthenticators,
    setDefaultAuthenticator,
} from '@aerogel/plugin-solid/auth';
import type { AccountBackend, AuthenticatorName } from '@aerogel/plugin-solid/auth';
import type Authenticator from '@aerogel/plugin-solid/auth/Authenticator';
import SolidStartupCrashFooter from '@aerogel/plugin-solid/components/SolidStartupCrashFooter.vue';
import { AuthenticationFailedError } from '@aerogel/plugin-solid/errors';
import { services } from '@aerogel/plugin-solid/services';
import Solid from '@aerogel/plugin-solid/services/Solid';
import SolidFake from '@aerogel/plugin-solid/services/Solid.fake';
import { DEFAULT_STATE } from '@aerogel/plugin-solid/services/Solid.state';
import { setupSoukai } from '@aerogel/plugin-solid/utils/soukai';
import ModelsWorker from '@aerogel/plugin-solid/workers/ModelsWorker';
import { clearTrackedModels, resetReactiveState, setReactivityConfig } from '@aerogel/reactivity';
import type { SolidUserProfile, SolidStore } from '@noeldemartin/solid-utils';
import { ComputedAttributesCache, InMemoryEngine, IndexedDBEngine, type SolidEngineConfig } from 'soukai-bis';
import appModels from 'virtual:aerogel-models';

import { testingRuntime } from './testing';

function setupTestingRuntime(): void {
    if (!globalThis.testingRuntime) {
        return;
    }

    Object.assign(globalThis.testingRuntime, testingRuntime);
}

export * from './auth';
export * from './components';
export * from './composables';
export * from './errors';
export * from './forms';
export * from './services';
export * from './testing';
export * from './utils';
export * from './workers';

export interface Options extends Pick<SolidEngineConfig, 'rateLimitsRetries' | 'rateLimitsMaxDelays'> {
    autoReconnect?: boolean;
    authenticators?: Record<string, Authenticator>;
    defaultAuthenticator?: AuthenticatorName | (() => AuthenticatorName);
    backend?: AccountBackend;
    onUserProfileLoaded?(user: SolidUserProfile, store: SolidStore): unknown;
}

export default function solid(options: Options = {}): Plugin {
    return {
        async install(app) {
            registerFakeService(Solid, SolidFake);

            const engine = globalThis.__aerogelStorybook__ ? new InMemoryEngine() : new IndexedDBEngine();

            setupSoukai({ engine, namespace: appNamespace(), models: appModels });
            setReactivityConfig({
                reportError: (error) => Errors.report(error),
                modelsCache: {
                    get: (key) => Cache.get(key),
                    set: (key, value) => Cache.set(key, value),
                    onDeleted: (listener) => Cache.listeners.add({ onDeleted: listener }),
                    onCleared: (listener) => Cache.listeners.add({ onCleared: listener }),
                },
                createModelsWorker: () => new ModelsWorker(appNamespace()),
            });

            globalThis.__aerogelStorybook__ && resetReactiveState();

            setupTestingRuntime();
            registerAuthenticators({ ...baseAuthenticators, ...options.authenticators });
            setDefaultAuthenticator(
                options.backend?.authenticator ??
                    getAuthenticator(
                        typeof options.defaultAuthenticator === 'function'
                            ? options.defaultAuthenticator()
                            : (options.defaultAuthenticator ?? 'uvdsl'),
                    ),
            );
            registerErrorHandler((error) => {
                if (!(error instanceof AuthenticationFailedError)) {
                    return;
                }
                return error.description ? `${error.message} (${error.description})` : error.message;
            });

            if (typeof options.autoReconnect === 'boolean') {
                DEFAULT_STATE.autoReconnect = options.autoReconnect;
                Solid.hasPersistedState() || (Solid.autoReconnect = options.autoReconnect);
            }

            if (options.onUserProfileLoaded) {
                Events.on('solid:user-profile-loaded', ([user, store]) => {
                    options.onUserProfileLoaded?.(user, store);
                });
            }

            if (!UI.hasComponent('startup-crash-footer')) {
                UI.registerComponent('startup-crash-footer', SolidStartupCrashFooter);
            }

            Solid.backend = options.backend ?? null;
            Solid.rateLimitsRetries = options.rateLimitsRetries;
            Solid.rateLimitsMaxDelays = options.rateLimitsMaxDelays;

            Events.on('purge-storage', async () => {
                try {
                    engine instanceof IndexedDBEngine && (await engine.clear());
                } finally {
                    clearTrackedModels();
                }
            });
            Events.on('clear-cache', () => engine.purgeMetadata());
            Events.on('clear-cache', () => engine instanceof IndexedDBEngine && engine.clearSnapshots());
            Events.on('clear-cache', () => ComputedAttributesCache.clear());
            Events.on('clear-cache', () => Solid.setState({ profiles: {}, staleProfiles: [] }));
            Events.on('clear-cache', () => Solid.clearTypeIndexesCache());

            await bootServices(app, services);
        },
    };
}
