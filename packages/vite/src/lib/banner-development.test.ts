import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Aerogel from '@aerogel/vite';
import { createServer } from 'vite';
import { describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

vi.mock('fs', async () => vi.importActual('fs'));

describe('Development banner', () => {
    it.each([
        { base: undefined, developmentHost: undefined, path: '/banner.png' },
        { base: './', developmentHost: undefined, path: '/banner.png' },
        { base: '/site', developmentHost: undefined, path: '/site/banner.png' },
        { base: '/site', developmentHost: 'example.test', path: '/site/banner.png' },
        { base: '/site/', developmentHost: 'example.test', path: '/site/banner.png' },
    ])('Serves the advertised image with $base base and $developmentHost host', async (options) => {
        // Arrange
        const server = await startServer(options.base, options.developmentHost);
        const { port } = server.httpServer!.address() as AddressInfo;

        // Act
        const bannerUrl = await vi.waitFor(async () => {
            const html = await server.transformIndexHtml('/index.html', '{{ socialMeta() }}');
            const url = html.match(/property="og:image" content="([^"]+)"/)?.[1];

            expect(url).toBeDefined();

            return new URL(url as string);
        });
        const response = await fetch(`http://localhost:${port}${bannerUrl.pathname}${bannerUrl.search}`);

        // Assert
        expect(bannerUrl.hostname).toEqual(options.developmentHost ?? 'localhost');
        expect(bannerUrl.pathname).toEqual(options.path);
        expect(response.status).toBe(200);
        expect(response.headers.get('Content-Type')).toEqual('image/png');
    });

    async function startServer(base?: string, developmentHost?: string) {
        const root = mkdtempSync(join(tmpdir(), 'aerogel-banner-'));

        onTestFinished(() => rmSync(root, { recursive: true, force: true }));
        mkdirSync(join(root, 'src/assets/img'), { recursive: true });
        writeFileSync(
            join(root, 'src/assets/img/icon.svg'),
            '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" /></svg>',
        );

        const server = await createServer({
            root,
            base,
            configFile: false,
            logLevel: 'silent',
            optimizeDeps: { noDiscovery: true },
            plugins: [Aerogel({ developmentHost })],
        });

        onTestFinished(() => server.close());

        return server.listen();
    }
});
