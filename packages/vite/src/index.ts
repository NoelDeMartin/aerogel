import { resolve } from 'node:path';

import { generate404Assets } from '@aerogel/vite/lib/404';
import { bannerMiddleware, generateBannerAsset, resolveBanner } from '@aerogel/vite/lib/banner';
import type { AppBanner } from '@aerogel/vite/lib/banner';
import { buildComponentsPlugin } from '@aerogel/vite/lib/components';
import {
    configureAliases,
    configureBuild,
    configureCodeSplitting,
    configureDependencies,
    configureDevelopmentHost,
    configureEnvironment,
    configurePublicDir,
    configureTests,
    configureWorkers,
} from '@aerogel/vite/lib/config';
import { getSourceHash } from '@aerogel/vite/lib/git';
import { renderHTML } from '@aerogel/vite/lib/html';
import { buildI18nPlugin, generateMessagesVirtualModule } from '@aerogel/vite/lib/i18n';
import {
    buildIconsPlugin,
    generateIconAssets,
    getManifestIcons,
    iconsMiddleware,
    resolveIconSource,
} from '@aerogel/vite/lib/icons';
import { loadLocales } from '@aerogel/vite/lib/lang';
import { generateMigrationsVirtualModule } from '@aerogel/vite/lib/migrations';
import type { AppInfo, Options, ThemeColors } from '@aerogel/vite/lib/options';
import { loadPackageInfo } from '@aerogel/vite/lib/package-parser';
import { buildPWAPlugin } from '@aerogel/vite/lib/pwa';
import {
    generateSolidAssets,
    generateSolidVirtualModule,
    generateWorkerSessionsVirtualModule,
    solidMiddleware,
} from '@aerogel/vite/lib/solid';
import type { ClientIDDocument } from '@aerogel/vite/lib/solid';
import {
    generateModelsDeclaration,
    generateModelsVirtualModule,
    isModelPath,
    generateModelsWorkerVirtualModule,
    generateSyncWorkerVirtualModule,
    generatePatchZodVirtualModule,
} from '@aerogel/vite/lib/soukai';
import { generateSetupVitestVirtualModule } from '@aerogel/vite/lib/testing';
import { stripQuery } from '@aerogel/vite/lib/urls';
import { after, arrayFilter, objectWithoutEmpty, stringToSlug } from '@noeldemartin/utils';
import TailwindCSS from '@tailwindcss/vite';
import Vue from '@vitejs/plugin-vue';
import VueJsx from '@vitejs/plugin-vue-jsx';
import type { VirtualAerogel } from 'virtual:aerogel';
import type { Plugin } from 'vite';
import type { ManifestOptions } from 'vite-plugin-pwa';

export type { Options, AppBanner, AppInfo, ClientIDDocument, ThemeColors };

export * from './resolvers';

export default function Aerogel(options: Options = {}): Plugin[] {
    const name = options.name ?? 'App';
    const app: AppInfo = {
        name,
        namespace: stringToSlug(name),
        root: resolve(process.cwd()),
        version: '?',
        sourceHash: getSourceHash(),
        description: options.description,
        basePath: '/',
        cacheDir: 'node_modules/.vite',
        baseUrl: process.env.AEROGEL_BASE_URL ?? options.baseUrl,
        developmentHost: options.developmentHost,
        themeColor:
            typeof options.themeColor === 'string'
                ? { light: options.themeColor, dark: options.themeColor }
                : options.themeColor,
        additionalManifestEntries: options.pwa ? (options.pwa.additionalManifestEntries ?? []) : [],
    };
    const manifest: Partial<ManifestOptions> = {
        theme_color: typeof options.themeColor === 'string' ? options.themeColor : undefined,
        ...objectWithoutEmpty({
            name: app.name,
            short_name: app.name,
            description: app.description,
        }),
    };
    const virtualHandlers: Record<string, () => string> = {
        'virtual:aerogel'() {
            const virtual: VirtualAerogel = {
                name: app.name,
                namespace: app.namespace,
                version: app.version,
                sourceHash: app.sourceHash,
                basePath: app.basePath,
                sourceUrl: app.sourceUrl,
                locales: app.locales ?? { en: 'English' },
                themeColor: app.themeColor,
            };

            return `export default ${JSON.stringify(virtual)};`;
        },
        'virtual:aerogel-solid': () => generateSolidVirtualModule(app, options),
        'virtual:aerogel-models': () => generateModelsVirtualModule(),
        'virtual:aerogel-models-worker': () => generateModelsWorkerVirtualModule(),
        'virtual:aerogel-sync-worker': () => generateSyncWorkerVirtualModule(),
        'virtual:aerogel-worker-sessions': () => generateWorkerSessionsVirtualModule(),
        'virtual:aerogel-messages': () => generateMessagesVirtualModule(),
        'virtual:aerogel-migrations': () => generateMigrationsVirtualModule(),
        '/_virtual/soukai-bis/patch-zod': () => generatePatchZodVirtualModule(),
        '/_virtual/aerogel-setup-vitest': () => generateSetupVitestVirtualModule(app),
    };
    const shouldPatchZod = () => !!options.lib || app.usesSoukai !== false;
    const AerogelPlugin: Plugin = {
        name: 'vite:aerogel',
        buildStart(buildOptions) {
            if (!Array.isArray(buildOptions.input) || !buildOptions.input[0]) {
                return;
            }

            loadPackageInfo(app, resolve(buildOptions.input[0], '../package.json'));
            loadLocales(app, resolve(buildOptions.input[0], '../src/lang/locales.json'));
        },
        configureServer(server) {
            server.httpServer?.once('listening', async () => {
                await after({ ms: 100 });

                app.baseUrl = options.developmentHost
                    ? `https://${options.developmentHost}${app.basePath}`
                    : (server.resolvedUrls?.network?.[0] ?? server.resolvedUrls?.local?.[0] ?? app.baseUrl);
            });

            server.middlewares.use(iconsMiddleware(app));
            server.middlewares.use(bannerMiddleware(app));
            server.middlewares.use(solidMiddleware(app));

            if (!options.lib) {
                const updateModelsDeclaration = (path: string) => {
                    if (!isModelPath(app.root, path)) {
                        return;
                    }

                    try {
                        generateModelsDeclaration(app.root);
                    } catch (error) {
                        server.config.logger.error(String(error));
                    }
                };

                server.watcher.on('add', updateModelsDeclaration);
                server.watcher.on('change', updateModelsDeclaration);
                server.watcher.on('unlink', updateModelsDeclaration);
            }

            loadPackageInfo(app, `${server.config.root}/package.json`);
            loadLocales(app, `${server.config.root}/src/lang/locales.json`);
        },
        config: (config, { mode }) => {
            app.root = resolve(config.root ?? app.root);

            if (!options.lib && options.generateIcons !== false) {
                resolveIconSource(app, app.root);
            }

            if (app.baseIconPath) {
                manifest.icons = getManifestIcons();
            }

            if (!options.lib) {
                resolveBanner(app, options);
                loadPackageInfo(app, resolve(app.root, 'package.json'));
                configurePublicDir(config, app.root);
                configureAliases(config, app.root);
            }

            configureBuild(config);
            configureDependencies(config, {
                virtualModules: Object.keys(virtualHandlers),
                patchZod: shouldPatchZod(),
            });
            configureEnvironment(config, mode);
            configureTests(config, options, app.root);
            configureWorkers(config, AerogelPlugin);
            configureDevelopmentHost(config, app);
            configureCodeSplitting(config);

            return config;
        },
        configResolved(config) {
            app.basePath = config.base;
            app.cacheDir = config.cacheDir;

            if (!options.lib) {
                generateModelsDeclaration(app.root);
            }
        },
        async generateBundle() {
            await generateIconAssets(this, app);
            await generateBannerAsset(this, app);

            generate404Assets(this, app, options);
            generateSolidAssets(this, app);
        },
        load(id) {
            return virtualHandlers[stripQuery(id)]?.();
        },
        resolveId(id) {
            if (!(stripQuery(id) in virtualHandlers)) {
                return;
            }

            return id;
        },
        transform(code, id) {
            if (id.endsWith('.jsonld')) {
                return `export default ${code}`;
            }
        },
        transformIndexHtml: {
            order: 'pre',
            handler: (html, context) => ({
                html: renderHTML(html, context.filename, app),
                tags: arrayFilter([
                    shouldPatchZod() && {
                        tag: 'script',
                        attrs: { type: 'module', src: '/_virtual/soukai-bis/patch-zod' },
                        injectTo: 'head-prepend',
                    },
                ]),
            }),
        },
    };

    return arrayFilter([
        Vue(),
        VueJsx(),
        TailwindCSS(),
        buildIconsPlugin(options, app),
        buildComponentsPlugin(options),
        buildI18nPlugin(options),
        buildPWAPlugin(options, app, manifest),
        AerogelPlugin,
    ]).flat();
}
