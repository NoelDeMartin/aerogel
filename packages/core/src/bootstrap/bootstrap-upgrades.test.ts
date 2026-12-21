import { Errors } from '@aerogel/core/errors';
import { defineModule } from '@aerogel/core/modules';
import { definePlugin } from '@aerogel/core/plugins';
import App from '@aerogel/core/services/App';
import Cache from '@aerogel/core/services/Cache';
import Events from '@aerogel/core/services/Events';
import type { EventsPayload } from '@aerogel/core/services/Events';
import { destroyServices } from '@aerogel/core/services/registry';
import Service from '@aerogel/core/services/Service';
import { resetServiceStores } from '@aerogel/core/services/store';
import { appNamespace } from '@aerogel/core/utils/app';
import { mock } from '@noeldemartin/testing';
import { Storage, facade, objectWithout } from '@noeldemartin/utils';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type { Component } from 'vue';

import { bootstrap } from './bootstrap';
import { defineMigration, defineMigrations, runMigrations, shouldRunMigration } from './migrations';

const virtualMigrations = vi.hoisted(() => ({}) as Record<string, () => Promise<unknown>>);

vi.mock('virtual:aerogel-migrations', () => ({
    default: virtualMigrations,
}));

vi.mock('vue', async () => {
    const vue = (await vi.importActual('vue')) as object;

    return {
        ...vue,
        createApp: vi.fn(() => ({
            mount: vi.fn(),
            use: vi.fn(),
            directive: vi.fn(),
            config: { globalProperties: {} },
        })),
    };
});

describe('Aerogel upgrades', () => {
    beforeEach(() => {
        Object.keys(virtualMigrations).forEach((key) => delete virtualMigrations[key]);
        App.setState('version', '1.0.0');
    });

    it('Skips upgrades on fresh installs and persists version', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const migration = vi.fn();
        const upgradeListener = vi.fn();
        const resolvePreviousVersion = vi.fn(() => null);

        // Act
        await bootstrap(rootComponent, {
            migrations: defineMigrations({ '1.0.0': migration }),
            resolvePreviousVersion,
            install() {
                Events.on('upgrade', upgradeListener);
            },
        });

        // Assert
        expect(resolvePreviousVersion).toHaveBeenCalledOnce();
        expect(migration).not.toHaveBeenCalled();
        expect(upgradeListener).not.toHaveBeenCalled();
        expect(App.lastVersion).toBe('1.0.0');
        expect(Storage.get(appStorageKey())).toEqual(expect.objectContaining({ lastVersion: '1.0.0' }));
    });

    it('Emits upgrade on first boot of legacy installs before application-ready and persists version', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const timeline: string[] = [];
        const upgradePayloads: EventsPayload['upgrade'][] = [];

        class UpgradeService extends Service {
            protected override async boot(): Promise<void> {
                timeline.push('service-boot');

                Events.on('upgrade', async (payload) => {
                    expect(App.lastVersion).toBe('0.9.0');

                    await Promise.resolve();

                    upgradePayloads.push(payload);
                    timeline.push('upgrade:service');
                });
                Events.on('application-ready', () => {
                    timeline.push('application-ready');
                });
                Events.on('application-mounted', () => {
                    timeline.push('application-mounted');
                });
            }
        }

        const plugin = definePlugin({
            install() {
                timeline.push('plugin-install');

                Events.on('upgrade', () => {
                    timeline.push('upgrade:plugin');
                });
            },
        });

        // Act
        await bootstrap(rootComponent, {
            services: { $upgrade: facade(UpgradeService) },
            plugins: [plugin],
            resolvePreviousVersion: () => '0.9.0',
            install() {
                timeline.push('options-install');

                Events.on('upgrade', () => {
                    timeline.push('upgrade:install');
                });
            },
        });

        // Assert
        expect(upgradePayloads).toEqual([{ previousVersion: '0.9.0', version: '1.0.0' }]);
        expect(timeline.slice(0, 2)).toEqual(expect.arrayContaining(['service-boot', 'plugin-install']));
        expect(timeline.slice(2, 3)).toEqual(['options-install']);
        expect(timeline.slice(3, 6)).toEqual(
            expect.arrayContaining(['upgrade:plugin', 'upgrade:install', 'upgrade:service']),
        );
        expect(timeline.slice(6)).toEqual(['application-ready', 'application-mounted']);
        expect(App.lastVersion).toBe('1.0.0');
        expect(Storage.get(appStorageKey())).toEqual(expect.objectContaining({ lastVersion: '1.0.0' }));
    });

    it('Does not emit upgrade when version is unchanged', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const listener = vi.fn();
        const resolvePreviousVersion = vi.fn(() => '0.9.0');

        await bootstrap(rootComponent);
        await resetForReboot();

        // Act
        await bootstrap(rootComponent, {
            resolvePreviousVersion,
            install() {
                Events.on('upgrade', listener);
            },
        });

        // Assert
        expect(resolvePreviousVersion).not.toHaveBeenCalled();
        expect(listener).not.toHaveBeenCalled();
        expect(App.lastVersion).toBe('1.0.0');
    });

    it('Skips upgrades when resolvePreviousVersion matches the current version', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const migration = vi.fn();
        const upgradeListener = vi.fn();
        const resolvePreviousVersion = vi.fn(() => '1.0.0');

        // Act
        await bootstrap(rootComponent, {
            migrations: defineMigrations({ '1.0.0': migration }),
            resolvePreviousVersion,
            install() {
                Events.on('upgrade', upgradeListener);
            },
        });

        // Assert
        expect(resolvePreviousVersion).toHaveBeenCalledOnce();
        expect(migration).not.toHaveBeenCalled();
        expect(upgradeListener).not.toHaveBeenCalled();
        expect(App.lastVersion).toBe('1.0.0');
        expect(Storage.get(appStorageKey())).toEqual(expect.objectContaining({ lastVersion: '1.0.0' }));
    });

    it('Skips upgrade tracking when app version is unknown', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const migration = vi.fn();
        const upgradeListener = vi.fn();
        const resolvePreviousVersion = vi.fn(() => '0.9.0');

        App.setState('version', '?');

        // Act
        await bootstrap(rootComponent, {
            migrations: defineMigrations({ '1.0.0': migration }),
            resolvePreviousVersion,
            install() {
                Events.on('upgrade', upgradeListener);
            },
        });

        // Assert
        expect(resolvePreviousVersion).not.toHaveBeenCalled();
        expect(migration).not.toHaveBeenCalled();
        expect(upgradeListener).not.toHaveBeenCalled();
        expect(App.lastVersion).toBeNull();
    });

    it('Emits upgrade on version upgrade and downgrade', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const upgradeListener = vi.fn();
        const downgradeListener = vi.fn();

        await bootstrap(rootComponent);
        await resetForReboot('1.1.0');

        // Act - Upgrade
        await bootstrap(rootComponent, {
            install() {
                Events.on('upgrade', upgradeListener);
            },
        });

        // Assert - Upgrade
        expect(upgradeListener).toHaveBeenCalledOnce();
        expect(upgradeListener).toHaveBeenCalledWith({ previousVersion: '1.0.0', version: '1.1.0' });
        expect(App.lastVersion).toBe('1.1.0');

        // Arrange - Downgrade
        await resetForReboot('0.9.0');

        // Act - Downgrade
        await bootstrap(rootComponent, {
            install() {
                Events.on('upgrade', downgradeListener);
            },
        });

        // Assert - Downgrade
        expect(downgradeListener).toHaveBeenCalledOnce();
        expect(downgradeListener).toHaveBeenCalledWith({ previousVersion: '1.1.0', version: '0.9.0' });
        expect(App.lastVersion).toBe('0.9.0');
    });

    it('Reports upgrade errors without persisting lastVersion and retries on next boot', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const error = new Error('Migration failed');
        const report = vi.spyOn(Errors.requireInstance(), 'report').mockResolvedValue();
        const readyListener = vi.fn();
        const retryListener = vi.fn();

        await bootstrap(rootComponent);
        await resetForReboot('1.1.0');

        // Act - First boot
        await bootstrap(rootComponent, {
            install() {
                Events.on('upgrade', async () => {
                    throw error;
                });
                Events.on('application-ready', readyListener);
            },
        });

        // Assert - First boot
        expect(report).toHaveBeenCalledOnce();
        expect(report).toHaveBeenCalledWith(error);
        expect(readyListener).toHaveBeenCalledOnce();
        expect(App.lastVersion).toBe('1.0.0');
        expect(Storage.get(appStorageKey())).toEqual(expect.objectContaining({ lastVersion: '1.0.0' }));

        // Arrange - Retry
        await resetForReboot('1.1.0');

        // Act - Retry
        await bootstrap(rootComponent, {
            install() {
                Events.on('upgrade', retryListener);
            },
        });

        // Assert - Retry
        expect(retryListener).toHaveBeenCalledOnce();
        expect(retryListener).toHaveBeenCalledWith({ previousVersion: '1.0.0', version: '1.1.0' });
        expect(App.lastVersion).toBe('1.1.0');
        expect(Storage.get(appStorageKey())).toEqual(expect.objectContaining({ lastVersion: '1.1.0' }));
    });

    it('Resumes declarative migrations from the last completed version on retry', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const executed: string[] = [];
        const upgradeListener = vi.fn();
        let failing = true;

        vi.spyOn(Errors.requireInstance(), 'report').mockResolvedValue();

        const migrations = defineMigrations({
            '1.1.0': () => executed.push('1.1.0'),
            '1.2.0': ({ previousVersion, version }) => {
                if (failing) {
                    throw new Error('Migration failed');
                }

                executed.push(`1.2.0(${previousVersion}->${version})`);
            },
        });

        await bootstrap(rootComponent);
        await resetForReboot('1.2.0');
        await bootstrap(rootComponent, { migrations });

        failing = false;

        await resetForReboot('1.2.0');

        // Act
        await bootstrap(rootComponent, {
            migrations,
            install() {
                Events.on('upgrade', upgradeListener);
            },
        });

        // Assert
        expect(executed).toEqual(['1.1.0', '1.2.0(1.0.0->1.2.0)']);
        expect(upgradeListener).toHaveBeenCalledWith({ previousVersion: '1.0.0', version: '1.2.0' });
        expect(App.lastVersion).toBe('1.2.0');
        expect(App.migratedVersion).toBeNull();
    });

    it('Resumes legacy install migrations on retry even if an earlier migration removed the legacy marker', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const executed: string[] = [];
        const upgradeListener = vi.fn();
        let failing = true;

        vi.spyOn(Errors.requireInstance(), 'report').mockResolvedValue();
        Storage.set('legacy-marker', true);
        App.setState('version', '1.2.0');

        const migrations = defineMigrations({
            '1.1.0': () => {
                Storage.remove('legacy-marker');
                executed.push('1.1.0');
            },
            '1.2.0': ({ previousVersion, version }) => {
                if (failing) {
                    throw new Error('Migration failed');
                }

                executed.push(`1.2.0(${previousVersion}->${version})`);
            },
        });

        const resolvePreviousVersion = () => (Storage.has('legacy-marker') ? '1.0.0' : null);

        await bootstrap(rootComponent, { migrations, resolvePreviousVersion });

        failing = false;

        await resetForReboot('1.2.0');

        // Act
        await bootstrap(rootComponent, {
            migrations,
            resolvePreviousVersion,
            install() {
                Events.on('upgrade', upgradeListener);
            },
        });

        // Assert
        expect(executed).toEqual(['1.1.0', '1.2.0(1.0.0->1.2.0)']);
        expect(upgradeListener).toHaveBeenCalledWith({ previousVersion: '1.0.0', version: '1.2.0' });
        expect(App.lastVersion).toBe('1.2.0');
        expect(App.migratedVersion).toBeNull();
    });

    it('Runs declarative app and module migrations in version order', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const executed: string[] = [];
        const futureMigration = vi.fn();

        await bootstrap(rootComponent);
        await Cache.set('stale-stats', { count: 42 });
        Storage.set('user-preferences', { theme: 'dark' });
        await resetForReboot('1.2.0');

        const analyticsModule = defineModule({
            migrations: defineMigrations({
                '1.0.0': () => executed.push('module:1.0.0'),
                '1.1.0': () => executed.push('module:1.1.0'),
            }),
        });

        const appMigrations = defineMigrations({
            '1.2.0': () => {
                const prefs = Storage.get<{ theme?: string; colorScheme?: string }>('user-preferences');

                if (prefs?.theme) {
                    Storage.set('user-preferences', { colorScheme: prefs.theme });
                }

                executed.push('app:1.2.0');
            },
            '1.1.0': async () => {
                await Cache.clear();
                executed.push('app:1.1.0');
            },
            '2.0.0': futureMigration,
        });

        // Act
        await bootstrap(rootComponent, {
            modules: [analyticsModule],
            migrations: appMigrations,
        });

        // Assert
        expect(executed).toEqual(['module:1.1.0', 'app:1.1.0', 'app:1.2.0']);
        expect(futureMigration).not.toHaveBeenCalled();
        expect(await Cache.get('stale-stats')).toBeUndefined();
        expect(Storage.get('user-preferences')).toEqual({ colorScheme: 'dark' });
        expect(App.lastVersion).toBe('1.2.0');
    });

    it('Auto-loads lazy file-based migrations from virtual:aerogel-migrations', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const executed: string[] = [];
        const oldLoader = vi.fn(async () => ({ default: defineMigration(() => executed.push('1.0.0')) }));
        const futureLoader = vi.fn(async () => ({ default: defineMigration(() => executed.push('2.0.0')) }));

        await bootstrap(rootComponent);
        await resetForReboot('1.2.0');

        virtualMigrations['/src/migrations/1.0.0.ts'] = oldLoader;
        virtualMigrations['/src/migrations/1.1.0.ts'] = async () => ({
            default: defineMigration(() => executed.push('app:1.1.0')),
        });
        virtualMigrations['/src/modules/analytics/migrations/1.1.0.ts'] = async () => ({
            default: defineMigration(() => executed.push('module:1.1.0')),
        });
        virtualMigrations['/src/migrations/1.2.0.ts'] = async () => ({
            default: defineMigration(async ({ previousVersion, version }) => {
                executed.push(`app:1.2.0(${previousVersion}->${version})`);
            }),
        });
        virtualMigrations['/src/migrations/2.0.0.ts'] = futureLoader;

        const declarativeModule = defineModule({
            migrations: defineMigrations({
                '1.1.0': () => executed.push('declarative-module:1.1.0'),
            }),
        });

        // Act
        await bootstrap(rootComponent, {
            modules: [declarativeModule],
            migrations: defineMigrations({
                '1.1.0': () => executed.push('declarative-app:1.1.0'),
            }),
        });

        // Assert
        expect(oldLoader).not.toHaveBeenCalled();
        expect(futureLoader).not.toHaveBeenCalled();
        expect(executed).toEqual([
            'module:1.1.0',
            'declarative-module:1.1.0',
            'app:1.1.0',
            'declarative-app:1.1.0',
            'app:1.2.0(1.0.0->1.2.0)',
        ]);
        expect(App.lastVersion).toBe('1.2.0');
    });

    it('Supports service-level versioned and legacy-data migrations on upgrade', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const CACHE_RESET_VERSION = '1.2.0';

        App.setState('version', '1.2.0');
        await Cache.set('legacy-cache-entry', 'old-shape');
        Storage.set('plugin:state', { legacyProfiles: { alice: {} }, keptSetting: true });

        class AppFeatureService extends Service {
            protected override async boot(): Promise<void> {
                Events.on('upgrade', async (upgrade) => {
                    if (shouldRunMigration(upgrade, CACHE_RESET_VERSION)) {
                        await Cache.clear();
                    }
                });
            }
        }

        class LibraryPluginService extends Service {
            protected override async boot(): Promise<void> {
                Events.on('upgrade', () => {
                    const persisted = Storage.get<Record<string, unknown>>('plugin:state');

                    if (persisted && 'legacyProfiles' in persisted) {
                        Storage.set('plugin:state', objectWithout(persisted, ['legacyProfiles']));
                    }
                });
            }
        }

        class VersionedService extends Service {
            public readonly ran: string[] = [];

            protected override async boot(): Promise<void> {
                Events.on('upgrade', (upgrade) =>
                    runMigrations(upgrade, {
                        '1.1.0': () => this.ran.push('1.1.0'),
                        '1.2.0': () => this.ran.push('1.2.0'),
                        '2.0.0': () => this.ran.push('2.0.0'),
                    }),
                );
            }
        }

        const versionedService = facade(VersionedService);

        // Act
        await bootstrap(rootComponent, {
            resolvePreviousVersion: () => (Storage.get('plugin:state') ? '1.0.0' : null),
            services: {
                $appFeature: facade(AppFeatureService),
                $libraryPlugin: facade(LibraryPluginService),
                $versioned: versionedService,
            },
        });

        // Assert
        expect(await Cache.get('legacy-cache-entry')).toBeUndefined();
        expect(Storage.get('plugin:state')).toEqual({ keptSetting: true });
        expect(versionedService.ran).toEqual(['1.1.0', '1.2.0']);
    });

    it('Runs pre-install migrations before user plugins and app services hydrate', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const timeline: string[] = [];
        let serviceSawMigratedValue: unknown;
        let pluginSawMigratedValue: unknown;

        await bootstrap(rootComponent);
        Storage.set('plugin:persisted', { legacyKey: 'old-value' });
        await resetForReboot('1.2.0');

        class AppStateService extends Service {
            protected override async boot(): Promise<void> {
                serviceSawMigratedValue = Storage.get('plugin:persisted');
                timeline.push('service-boot');
            }
        }

        const userPlugin = definePlugin({
            name: 'custom-plugin',
            install() {
                pluginSawMigratedValue = Storage.get('plugin:persisted');
                timeline.push('plugin-install');
            },
        });

        virtualMigrations['/src/migrations/1.1.0.ts'] = async () => ({
            default: defineMigration(
                () => {
                    const current = Storage.get<{ legacyKey?: string }>('plugin:persisted');

                    if (current?.legacyKey) {
                        Storage.set('plugin:persisted', { newKey: current.legacyKey });
                    }

                    timeline.push('pre-install:1.1.0');
                },
                { phase: 'pre-install' },
            ),
        });
        virtualMigrations['/src/migrations/1.2.0.ts'] = async () => ({
            default: defineMigration(() => {
                timeline.push('post-install:1.2.0');
            }),
        });

        // Act
        await bootstrap(rootComponent, {
            plugins: [userPlugin],
            services: { $appState: facade(AppStateService) },
            install() {
                timeline.push('options-install');
            },
        });

        // Assert
        expect(serviceSawMigratedValue).toEqual({ newKey: 'old-value' });
        expect(pluginSawMigratedValue).toEqual({ newKey: 'old-value' });
        expect(timeline[0]).toBe('pre-install:1.1.0');
        expect(timeline.slice(1, 3)).toEqual(expect.arrayContaining(['service-boot', 'plugin-install']));
        expect(timeline.slice(3)).toEqual(['options-install', 'post-install:1.2.0']);
        expect(App.lastVersion).toBe('1.2.0');
        expect(App.plugin('custom-plugin')).toEqual(userPlugin);
    });

    it('Reports pre-install migration errors, skips post-install upgrades, and retries on next boot', async () => {
        // Arrange
        const rootComponent = mock<Component>();
        const error = new Error('Pre-boot migration failed');
        const report = vi.spyOn(Errors.requireInstance(), 'report').mockResolvedValue();
        const afterBootMigration = vi.fn();
        const upgradeListener = vi.fn();
        const readyListener = vi.fn();
        let failing = true;

        const migrations = defineMigrations({
            '1.1.0': defineMigration(
                () => {
                    if (failing) {
                        throw error;
                    }
                },
                { phase: 'pre-install' },
            ),
            '1.2.0': afterBootMigration,
        });

        await bootstrap(rootComponent);
        await resetForReboot('1.2.0');

        // Act - First boot (fails in pre-install)
        await bootstrap(rootComponent, {
            migrations,
            install() {
                Events.on('upgrade', upgradeListener);
                Events.on('application-ready', readyListener);
            },
        });

        // Assert - First boot
        expect(report).toHaveBeenCalledOnce();
        expect(report).toHaveBeenCalledWith(error);
        expect(afterBootMigration).not.toHaveBeenCalled();
        expect(upgradeListener).not.toHaveBeenCalled();
        expect(readyListener).toHaveBeenCalledOnce();
        expect(App.lastVersion).toBe('1.0.0');

        // Act - Retry
        failing = false;
        await resetForReboot('1.2.0');
        await bootstrap(rootComponent, {
            migrations,
            install() {
                Events.on('upgrade', upgradeListener);
            },
        });

        // Assert - Retry
        expect(afterBootMigration).toHaveBeenCalledOnce();
        expect(upgradeListener).toHaveBeenCalledOnce();
        expect(App.lastVersion).toBe('1.2.0');
    });

    function appStorageKey(): string {
        return `${appNamespace()}:app`;
    }

    async function resetForReboot(version: string = '1.0.0'): Promise<void> {
        Events.reset();

        await destroyServices();

        resetServiceStores();

        App.setState('version', version);
    }
});
