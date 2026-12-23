import { ICONS } from '@aerogel/vite/lib/icons';
import type { AppInfo, Options } from '@aerogel/vite/lib/options';
import { md5 } from '@noeldemartin/utils';
import type { VirtualAerogelSolid } from 'virtual:aerogel-solid';
import type { Connect } from 'vite';
import type { Rollup } from 'vite';

function createClientIDDocument(app: AppInfo): ClientIDDocument | null {
    if (!app.baseUrl) {
        // oxlint-disable-next-line no-console
        console.warn(
            'It was not possible to create a Solid ClientID document because the baseUrl ' +
                'is missing, to remove this warning add a `baseUrl` option in the Aerogel ' +
                'vite plugin options or set the AEROGEL_BASE_URL environment variable.',
        );

        return null;
    }

    const baseUrl = app.baseUrl.endsWith('/') ? app.baseUrl : `${app.baseUrl}/`;
    const clientID: ClientIDDocument = {
        '@context': 'https://www.w3.org/ns/solid/oidc-context.jsonld',
        client_id: `${baseUrl}clientid.jsonld`,
        client_name: app.name,
        redirect_uris: [baseUrl],
        client_uri: baseUrl,
        scope: 'openid profile offline_access webid',
        grant_types: ['refresh_token', 'authorization_code'],
        response_types: ['code'],
    };

    if (app.baseIconPath) {
        clientID.logo_uri = baseUrl + ICONS.pwa512.fileName;
    }

    return clientID;
}

export interface ClientIDDocument {
    '@context': 'https://www.w3.org/ns/solid/oidc-context.jsonld';
    client_id: string;
    client_name: string;
    redirect_uris: [string, ...string[]];
    client_uri: string;
    logo_uri?: string;
    scope: string;
    grant_types: string[];
    response_types: string[];
}

export function generateSolidAssets(context: Rollup.PluginContext, app: AppInfo): void {
    if (!app.plugins?.includes('solid')) {
        return;
    }

    const clientID = createClientIDDocument(app);

    if (!clientID) {
        return;
    }

    const clientIdJSON = JSON.stringify(clientID);

    context.emitFile({
        type: 'asset',
        fileName: 'clientid.jsonld',
        source: clientIdJSON,
    });

    app.additionalManifestEntries.push({
        url: 'clientid.jsonld',
        revision: md5(clientIdJSON),
    });
}

export function generateSolidVirtualModule(app: AppInfo, options: Options): string {
    const clientId = options.solidClientId ?? true;
    const clientIdDocument = typeof clientId !== 'boolean' ? clientId : createClientIDDocument(app);
    const virtual: VirtualAerogelSolid = {};

    if (clientId && clientIdDocument) {
        virtual.clientID = clientIdDocument;
    }

    return `export default ${JSON.stringify(virtual)};`;
}

export function solidMiddleware(app: AppInfo): Connect.NextHandleFunction {
    return (request, response, next) => {
        if (!request.url?.endsWith('/clientid.jsonld')) {
            next();

            return;
        }

        const clientID = createClientIDDocument(app);

        if (!clientID) {
            next();

            return;
        }

        response.statusCode = 200;
        response.setHeader('Content-Type', 'application/ld+json');
        response.write(JSON.stringify(clientID), 'utf-8');
        response.end();
    };
}

export function generateWorkerSessionsVirtualModule(): string {
    const patterns = ['/src/auth/worker-sessions/*.ts', '!/src/auth/worker-sessions/*.test.ts'];

    return [
        `const files = import.meta.glob(${JSON.stringify(patterns)});`,
        'const sessions = Object.entries(files).map(([path, load]) => [path.slice(path.lastIndexOf("/") + 1, -3), load]);',
        'export default Object.fromEntries(sessions);',
    ].join('\n');
}
