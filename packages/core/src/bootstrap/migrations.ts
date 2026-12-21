import { arraySorted, compareVersions, fail, stringMatch } from '@noeldemartin/utils';
import type { CompareVersionsOptions } from '@noeldemartin/utils';

function compareMigrationFileNames(a: string, b: string): number {
    const aIsModule = a.includes('/modules/');
    const bIsModule = b.includes('/modules/');

    if (aIsModule === bIsModule) {
        return a.localeCompare(b);
    }

    return aIsModule ? -1 : 1;
}

function isMigrationDefinition(value: unknown): value is UpgradeMigrationDefinition {
    return (
        typeof value === 'object' && value !== null && typeof (value as UpgradeMigrationDefinition).run === 'function'
    );
}

function isLazyMigration(value: unknown): value is LazyUpgradeMigration {
    return typeof value === 'object' && value !== null && typeof (value as LazyUpgradeMigration).load === 'function';
}

function normalizeMigration(migration: UpgradeMigration): UpgradeMigrationDefinition {
    return typeof migration === 'function' ? { run: migration, phase: 'post-install' } : migration;
}

async function resolveMigration(
    migration: UpgradeMigration | LazyUpgradeMigration,
): Promise<UpgradeMigrationDefinition> {
    return isLazyMigration(migration) ? migration.load() : normalizeMigration(migration);
}

async function loadMigrationModule(
    fileName: string,
    loader: () => Promise<unknown>,
): Promise<UpgradeMigrationDefinition> {
    const module = (await loader()) as { default?: unknown } | undefined;
    const migration = module?.default;

    if (typeof migration === 'function') {
        return normalizeMigration(migration as UpgradeMigrationFunction);
    }

    if (isMigrationDefinition(migration)) {
        return migration;
    }

    throw new Error(`Migration file '${fileName}' must export a migration as default`);
}

/**
 * When a migration runs during bootstrap:
 *
 * - `pre-install`: after the core plugins and services (Storage, Cache, Events, etc.) have booted, but before the
 *   application installs: app and module services, user plugins and `options.install()`. Use it to migrate persisted
 *   state that those read when they boot.
 * - `post-install`: once the whole application is installed, right before the `upgrade` event.
 */
export type UpgradeMigrationPhase = 'pre-install' | 'post-install';

export interface UpgradeEvent {
    previousVersion: string;
    version: string;
}

export type UpgradeMigrationFunction = (event: UpgradeEvent) => unknown;

export interface UpgradeMigrationOptions {
    phase?: UpgradeMigrationPhase;
}

export interface UpgradeMigrationDefinition {
    run: UpgradeMigrationFunction;
    phase: UpgradeMigrationPhase;
}

export interface LazyUpgradeMigration {
    load(): Promise<UpgradeMigrationDefinition>;
}

export type UpgradeMigration = UpgradeMigrationFunction | UpgradeMigrationDefinition;
export type UpgradeMigrations = Record<string, UpgradeMigration>;
export type ResolvableUpgradeMigrations = Record<string, UpgradeMigration | LazyUpgradeMigration>;
export type UpgradeMigrationModules = Record<string, () => Promise<unknown>>;

export interface RunMigrationsOptions extends CompareVersionsOptions {
    phase?: UpgradeMigrationPhase;
    resumeFrom?: string | null;
    onVersionMigrated?: (version: string) => unknown;
}

/**
 * Defines a migration that runs once the application is upgraded to (or past) the version it is registered with.
 *
 * Migrations must be idempotent: if a later migration fails, the upgrade is not completed and is retried on the next
 * boot, so a migration that already ran may run again. This is especially likely with `pre-install` migrations, given
 * that every `post-install` migration of the same upgrade runs after them.
 */
export function defineMigration(migration: UpgradeMigrationFunction): UpgradeMigrationDefinition;

/**
 * Defines a migration that runs once the application is upgraded to (or past) the version it is registered with.
 *
 * Migrations must be idempotent: if a later migration fails, the upgrade is not completed and is retried on the next
 * boot, so a migration that already ran may run again. This is especially likely with `pre-install` migrations, given
 * that every `post-install` migration of the same upgrade runs after them.
 *
 * @param options.phase When the migration runs during bootstrap, `post-install` by default (see UpgradeMigrationPhase).
 */
export function defineMigration(
    options: UpgradeMigrationOptions,
    migration: UpgradeMigrationFunction,
): UpgradeMigrationDefinition;

export function defineMigration(
    migrationOrOptions: UpgradeMigrationFunction | UpgradeMigrationOptions,
    migration?: UpgradeMigrationFunction,
): UpgradeMigrationDefinition {
    if (typeof migrationOrOptions === 'function') {
        return {
            run: migrationOrOptions,
            phase: 'post-install',
        };
    }

    return {
        run: migration ?? fail('Migration function is missing'),
        phase: migrationOrOptions.phase ?? 'post-install',
    };
}

export function defineMigrations<T extends UpgradeMigrations>(migrations: T): T {
    return migrations;
}

export function resolveMigrationModules(modules: UpgradeMigrationModules): ResolvableUpgradeMigrations[] {
    const migrations: ResolvableUpgradeMigrations[] = [];

    for (const fileName of arraySorted(Object.keys(modules), compareMigrationFileNames)) {
        const version = stringMatch<2>(fileName, /.*\/migrations\/v?([^/_]+)(?:_[^/]+)?\.ts$/)?.[1];
        const loader = modules[fileName];

        if (!version || version === 'next' || !loader) {
            continue;
        }

        let loadedMigration: Promise<UpgradeMigrationDefinition> | null = null;

        migrations.push({
            [version]: { load: () => (loadedMigration ??= loadMigrationModule(fileName, loader)) },
        });
    }

    return migrations;
}

export function shouldRunMigration(
    event: UpgradeEvent,
    targetVersion: string,
    options?: CompareVersionsOptions,
): boolean {
    if (compareVersions(event.version, targetVersion, options) < 0) {
        return false;
    }

    return compareVersions(event.previousVersion, targetVersion, options) < 0;
}

export async function runMigrations(
    event: UpgradeEvent,
    migrations: ResolvableUpgradeMigrations | ResolvableUpgradeMigrations[],
    options: RunMigrationsOptions = {},
): Promise<void> {
    const { phase, resumeFrom, onVersionMigrated, ...compareOptions } = options;
    const entries = (Array.isArray(migrations) ? migrations : [migrations]).flatMap((map) => Object.entries(map));
    const pendingEntries = entries
        .filter(([targetVersion]) => shouldRunMigration(event, targetVersion, compareOptions))
        .filter(([targetVersion]) => !resumeFrom || compareVersions(targetVersion, resumeFrom, compareOptions) > 0)
        .sort(([a], [b]) => compareVersions(a, b, compareOptions));

    const phaseMigrations: [string, UpgradeMigrationDefinition][] = [];

    for (const [targetVersion, migration] of pendingEntries) {
        const definition = await resolveMigration(migration);

        if (!phase || definition.phase === phase) {
            phaseMigrations.push([targetVersion, definition]);
        }
    }

    for (const [index, [targetVersion, migration]] of phaseMigrations.entries()) {
        await migration.run(event);

        const nextVersion = phaseMigrations[index + 1]?.[0];

        if (nextVersion === undefined || compareVersions(nextVersion, targetVersion, compareOptions) !== 0) {
            await onVersionMigrated?.(targetVersion);
        }
    }
}
