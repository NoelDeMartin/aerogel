import App from '@aerogel/core/services/App';

import type { Plugin } from './Plugin';

export * from './Plugin';

export function definePlugin<T extends Plugin>(plugin: T): T {
    return plugin;
}

export function registerPlugins(plugins: Plugin[]): void {
    App.setState(
        'plugins',
        plugins.reduce(
            (pluginsMap, plugin) => {
                if (plugin.name) {
                    pluginsMap[plugin.name] = plugin;
                }

                return pluginsMap;
            },
            {} as Record<string, Plugin>,
        ),
    );
}

export async function installPlugins(plugins: Plugin[], ...args: Parameters<Plugin['install']>): Promise<void> {
    // oxlint-disable-next-line typescript/await-thenable
    await Promise.all(plugins.map((plugin) => plugin.install(...args)) ?? []);
}
