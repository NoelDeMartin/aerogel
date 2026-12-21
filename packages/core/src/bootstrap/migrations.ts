import { arraySorted, compareVersions, stringMatch } from '@noeldemartin/utils';
import type { CompareVersionsOptions } from '@noeldemartin/utils';

function compareMigrationFileNames(a: string, b: string): number {
    const aIsModule = a.includes('/modules/');
    const bIsModule = b.includes('/modules/');

    if (aIsModule === bIsModule) {
        return a.localeCompare(b);
    }

    return aIsModule ? -1 : 1;
}

export interface UpgradeEvent {
    previousVersion: string;
    version: string;
}

export type UpgradeMigration = (event: UpgradeEvent) => unknown;
export type UpgradeMigrations = Record<string, UpgradeMigration>;
export type UpgradeMigrationModules = Record<string, () => Promise<unknown>>;

export interface RunMigrationsOptions extends CompareVersionsOptions {
    resumeFrom?: string | null;
    onVersionMigrated?: (version: string) => unknown;
}

export function defineMigration(migration: UpgradeMigration): UpgradeMigration {
    return migration;
}

export function defineMigrations<T extends UpgradeMigrations>(migrations: T): T {
    return migrations;
}

export function resolveMigrationModules(modules: UpgradeMigrationModules): UpgradeMigrations[] {
    const migrations: UpgradeMigrations[] = [];

    for (const fileName of arraySorted(Object.keys(modules), compareMigrationFileNames)) {
        const version = stringMatch<2>(fileName, /.*\/migrations\/v?(.+)\.ts$/)?.[1];
        const loader = modules[fileName];

        if (!version || !loader) {
            continue;
        }

        migrations.push({
            [version]: async (event) => {
                const loaded = (await loader()) as { default?: unknown } | undefined;

                if (typeof loaded?.default !== 'function') {
                    throw new Error(`Migration file '${fileName}' must export a migration function as default`);
                }

                await (loaded.default as UpgradeMigration)(event);
            },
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
    migrations: UpgradeMigrations | UpgradeMigrations[],
    options: RunMigrationsOptions = {},
): Promise<void> {
    const { resumeFrom, onVersionMigrated, ...compareOptions } = options;
    const entries = (Array.isArray(migrations) ? migrations : [migrations]).flatMap((map) => Object.entries(map));
    const pending = entries
        .filter(([targetVersion]) => shouldRunMigration(event, targetVersion, compareOptions))
        .filter(([targetVersion]) => !resumeFrom || compareVersions(targetVersion, resumeFrom, compareOptions) > 0)
        .sort(([a], [b]) => compareVersions(a, b, compareOptions));

    for (const [index, [targetVersion, migration]] of pending.entries()) {
        await migration(event);

        const nextVersion = pending[index + 1]?.[0];

        if (nextVersion === undefined || compareVersions(nextVersion, targetVersion, compareOptions) !== 0) {
            await onVersionMigrated?.(targetVersion);
        }
    }
}
