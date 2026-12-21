import { describe, expect, it, vi } from 'vite-plus/test';

import {
    defineMigration,
    defineMigrations,
    resolveMigrationModules,
    runMigrations,
    shouldRunMigration,
} from './migrations';

describe('Migrations', () => {
    it('runs migrations between the previous and current versions on upgrades', () => {
        expect(shouldRunMigration({ previousVersion: '0.1.0', version: '0.3.0' }, '0.1.0')).toBe(false);
        expect(shouldRunMigration({ previousVersion: '0.1.0', version: '0.3.0' }, '0.2.0')).toBe(true);
        expect(shouldRunMigration({ previousVersion: '0.1.0', version: '0.3.0' }, '0.3.0')).toBe(true);
        expect(shouldRunMigration({ previousVersion: '0.1.0', version: '0.3.0' }, '0.4.0')).toBe(false);
    });

    it('runs pre-release migrations on pre-release upgrades', () => {
        expect(shouldRunMigration({ previousVersion: '0.2.0-beta.2', version: '0.2.0-beta.3' }, '0.2.0-beta.3')).toBe(
            true,
        );
        expect(shouldRunMigration({ previousVersion: '0.2.0-beta.3', version: '0.2.0' }, '0.2.0-beta.3')).toBe(false);
    });

    it('skips migrations on downgrades', () => {
        expect(shouldRunMigration({ previousVersion: '0.3.0', version: '0.2.0' }, '0.2.0')).toBe(false);
        expect(shouldRunMigration({ previousVersion: '0.3.0', version: '0.2.0' }, '0.3.0')).toBe(false);
    });

    it('runs pending migrations sequentially in ascending version order', async () => {
        // Arrange
        const executed: string[] = [];
        const migrations = defineMigrations({
            '0.3.0': async () => {
                executed.push('0.3.0:start');
                await Promise.resolve();
                executed.push('0.3.0:end');
            },
            '0.1.0': () => {
                executed.push('0.1.0');
            },
            '0.2.0-beta.3': async () => {
                executed.push('0.2.0-beta.3:start');
                await Promise.resolve();
                executed.push('0.2.0-beta.3:end');
            },
            '0.2.0': () => {
                executed.push('0.2.0');
            },
            '0.4.0': () => {
                executed.push('0.4.0');
            },
        });

        // Act
        await runMigrations({ previousVersion: '0.1.0', version: '0.3.0' }, migrations);

        // Assert
        expect(executed).toEqual(['0.2.0-beta.3:start', '0.2.0-beta.3:end', '0.2.0', '0.3.0:start', '0.3.0:end']);
    });

    it('merges multiple migration maps in version order while preserving registration order for ties', async () => {
        // Arrange
        const executed: string[] = [];
        const moduleMigrations = defineMigrations({
            '0.2.0': () => executed.push('module:0.2.0'),
            '0.1.0': () => executed.push('module:0.1.0'),
        });
        const appMigrations = defineMigrations({
            '0.2.0': () => executed.push('app:0.2.0'),
            '0.1.5': () => executed.push('app:0.1.5'),
        });

        // Act
        await runMigrations({ previousVersion: '0.0.0', version: '0.2.0' }, [moduleMigrations, appMigrations]);

        // Assert
        expect(executed).toEqual(['module:0.1.0', 'app:0.1.5', 'module:0.2.0', 'app:0.2.0']);
    });

    it('notifies once each version has been migrated', async () => {
        // Arrange
        const migrated: string[] = [];
        const migrations = [
            defineMigrations({ '0.2.0': () => {}, '0.1.0': () => {} }),
            defineMigrations({ '0.2.0': () => {} }),
        ];

        // Act
        await runMigrations({ previousVersion: '0.0.0', version: '0.2.0' }, migrations, {
            onVersionMigrated: (version) => migrated.push(version),
        });

        // Assert
        expect(migrated).toEqual(['0.1.0', '0.2.0']);
    });

    it('resumes after the given version without altering the event', async () => {
        // Arrange
        const event = { previousVersion: '0.1.0', version: '0.3.0' };
        const completedMigration = vi.fn();
        const pendingMigration = vi.fn();
        const migrations = defineMigrations({
            '0.2.0': completedMigration,
            '0.3.0': pendingMigration,
        });

        // Act
        await runMigrations(event, migrations, { resumeFrom: '0.2.0' });

        // Assert
        expect(completedMigration).not.toHaveBeenCalled();
        expect(pendingMigration).toHaveBeenCalledWith(event);
    });

    it('forwards custom compareVersions options', async () => {
        // Arrange
        const devMigration = vi.fn();
        const alphaMigration = vi.fn();
        const migrations = defineMigrations({
            '1.0.0-dev.1': devMigration,
            '1.0.0-alpha.1': alphaMigration,
        });

        // Act
        await runMigrations({ previousVersion: '1.0.0-dev.1', version: '1.0.0-alpha.1' }, migrations, {
            prereleaseOrder: 'conventional',
        });

        // Assert
        expect(devMigration).not.toHaveBeenCalled();
        expect(alphaMigration).toHaveBeenCalledOnce();
    });

    it('resolves lazy migration modules from file paths without loading skipped versions', async () => {
        // Arrange
        const executed: string[] = [];
        const skippedOldLoader = vi.fn(async () => ({ default: defineMigration(() => executed.push('old')) }));
        const skippedFutureLoader = vi.fn(async () => ({ default: defineMigration(() => executed.push('future')) }));
        const moduleLoader = vi.fn(async () => ({ default: defineMigration(() => executed.push('module:1.1.0')) }));
        const appLoader = vi.fn(async () => ({ default: defineMigration(() => executed.push('app:1.1.0')) }));
        const preReleaseLoader = vi.fn(async () => ({
            default: defineMigration(() => executed.push('app:1.1.0-beta.2')),
        }));
        const vPrefixedLoader = vi.fn(async () => ({ default: defineMigration(() => executed.push('app:1.2.0')) }));
        const nextLoader = vi.fn(async () => ({ default: defineMigration(() => executed.push('next')) }));

        const migrations = resolveMigrationModules({
            '/src/migrations/1.0.0.ts': skippedOldLoader,
            '/src/migrations/1.1.0.ts': appLoader,
            '/src/modules/analytics/migrations/1.1.0.ts': moduleLoader,
            '/src/migrations/1.1.0-beta.2.ts': preReleaseLoader,
            '/src/migrations/v1.2.0.ts': vPrefixedLoader,
            '/src/migrations/2.0.0.ts': skippedFutureLoader,
            '/src/migrations/next.ts': nextLoader,
        });

        // Act
        await runMigrations({ previousVersion: '1.0.0', version: '1.2.0' }, migrations);

        // Assert
        expect(skippedOldLoader).not.toHaveBeenCalled();
        expect(skippedFutureLoader).not.toHaveBeenCalled();
        expect(nextLoader).not.toHaveBeenCalled();
        expect(executed).toEqual(['app:1.1.0-beta.2', 'module:1.1.0', 'app:1.1.0', 'app:1.2.0']);
    });

    it('throws when a lazy migration module does not export a default function', async () => {
        // Arrange
        const migrations = resolveMigrationModules({
            '/src/migrations/1.1.0.ts': async () => ({ default: 'not-a-function' }),
        });

        // Act & Assert
        await expect(runMigrations({ previousVersion: '1.0.0', version: '1.1.0' }, migrations)).rejects.toThrow(
            "Migration file '/src/migrations/1.1.0.ts' must export a migration as default",
        );
    });

    it('filters migrations by phase and loads lazy modules at most once across phases', async () => {
        // Arrange
        const executed: string[] = [];
        const beforeBootLoader = vi.fn(async () => ({
            default: defineMigration({ phase: 'pre-install' }, () => executed.push('lazy:pre-install')),
        }));
        const afterBootLoader = vi.fn(async () => ({
            default: defineMigration(() => executed.push('lazy:post-install')),
        }));
        const skippedLoader = vi.fn(async () => ({
            default: defineMigration({ phase: 'pre-install' }, () => executed.push('lazy:skipped')),
        }));

        const migrations = [
            ...resolveMigrationModules({
                '/src/migrations/1.1.0.ts': beforeBootLoader,
                '/src/migrations/1.2.0.ts': afterBootLoader,
                '/src/migrations/2.0.0.ts': skippedLoader,
            }),
            defineMigrations({
                '1.1.0': defineMigration({ phase: 'pre-install' }, () => executed.push('inline:pre-install')),
                '1.2.0': () => executed.push('inline:post-install'),
            }),
        ];

        // Act
        await runMigrations({ previousVersion: '1.0.0', version: '1.2.0' }, migrations, { phase: 'pre-install' });
        await runMigrations({ previousVersion: '1.0.0', version: '1.2.0' }, migrations, { phase: 'post-install' });

        // Assert
        expect(skippedLoader).not.toHaveBeenCalled();
        expect(beforeBootLoader).toHaveBeenCalledOnce();
        expect(afterBootLoader).toHaveBeenCalledOnce();
        expect(executed).toEqual([
            'lazy:pre-install',
            'inline:pre-install',
            'lazy:post-install',
            'inline:post-install',
        ]);
    });

    it('resolves labelled migration modules in alphabetical order for the same version', async () => {
        // Arrange
        const executed: string[] = [];
        const settingsLoader = vi.fn(async () => ({ default: () => executed.push('1.1.0_settings') }));
        const cacheLoader = vi.fn(async () => ({ default: () => executed.push('1.1.0_cache') }));
        const preReleaseLoader = vi.fn(async () => ({ default: () => executed.push('1.1.0-beta.2_state') }));
        const nextLoader = vi.fn(async () => ({ default: () => executed.push('next_cache') }));
        const migrations = resolveMigrationModules({
            '/src/migrations/v1.1.0_settings.ts': settingsLoader,
            '/src/migrations/v1.1.0_cache.ts': cacheLoader,
            '/src/migrations/1.1.0-beta.2_state.ts': preReleaseLoader,
            '/src/migrations/next_cache.ts': nextLoader,
        });

        // Act
        await runMigrations({ previousVersion: '1.0.0', version: '1.1.0' }, migrations);

        // Assert
        expect(nextLoader).not.toHaveBeenCalled();
        expect(executed).toEqual(['1.1.0-beta.2_state', '1.1.0_cache', '1.1.0_settings']);
    });

    it('runs labelled migrations of the same version in their own phases', async () => {
        // Arrange
        const executed: string[] = [];
        const migrations = resolveMigrationModules({
            '/src/migrations/1.1.0_cache.ts': async () => ({ default: () => executed.push('cache') }),
            '/src/migrations/1.1.0_state.ts': async () => ({
                default: defineMigration({ phase: 'pre-install' }, () => executed.push('state')),
            }),
        });

        // Act
        await runMigrations({ previousVersion: '1.0.0', version: '1.1.0' }, migrations, { phase: 'pre-install' });

        const executedBeforeInstall = [...executed];

        await runMigrations({ previousVersion: '1.0.0', version: '1.1.0' }, migrations, { phase: 'post-install' });

        // Assert
        expect(executedBeforeInstall).toEqual(['state']);
        expect(executed).toEqual(['state', 'cache']);
    });
});
