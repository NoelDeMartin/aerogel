import { existsSync, readFileSync } from 'node:fs';

import type { AppInfo } from '@aerogel/vite/lib/options';
import { objectWithoutEmpty } from '@noeldemartin/utils';

const SOUKAI_PACKAGES = ['soukai-bis', '@aerogel/plugin-solid', '@aerogel/plugin-local-first'];

interface PackageJson {
    version: string;
    repository?: string | { type: string; url: string };
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
}

function getSourceUrl(packageJson: PackageJson): string | null {
    if (!packageJson.repository) {
        return null;
    }

    if (typeof packageJson.repository === 'object') {
        return packageJson.repository.url.replace(`.${packageJson.repository.type}`, '');
    }

    return packageJson.repository?.replace('github:', 'https://github.com/');
}

function getPackages(packageJson: PackageJson): string[] {
    return Object.keys(packageJson.dependencies ?? {}).filter((dependency) => dependency.startsWith('@aerogel/'));
}

function getPlugins(packageJson: PackageJson): string[] {
    return Object.keys(packageJson.dependencies ?? {})
        .filter((dependency) => dependency.startsWith('@aerogel/plugin-'))
        .map((plugin) => plugin.substring(16));
}

function usesSoukai(packageJson: PackageJson): boolean {
    const dependencies = { ...packageJson.dependencies, ...packageJson.devDependencies };

    return SOUKAI_PACKAGES.some((name) => name in dependencies);
}

export function loadPackageInfo(app: AppInfo, packageJsonPath: string): void {
    if (!existsSync(packageJsonPath)) {
        return;
    }

    const packageJson = JSON.parse(readFileSync(packageJsonPath).toString()) as PackageJson;
    const parsed: Partial<AppInfo> = objectWithoutEmpty({
        version: packageJson.version,
        sourceUrl: getSourceUrl(packageJson),
        packages: getPackages(packageJson),
        plugins: getPlugins(packageJson),
        usesSoukai: usesSoukai(packageJson),
    });

    Object.assign(app, parsed);
}
