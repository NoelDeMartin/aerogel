import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Aerogel from '@aerogel/vite';
import type { Options } from '@aerogel/vite';
import { createServer } from 'vite';
import { describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

vi.mock('fs', async () => vi.importActual('fs'));

describe('Zod patch', () => {
    it.each([
        { dependencies: { 'soukai-bis': '*' } },
        { devDependencies: { 'soukai-bis': '*' } },
        { dependencies: { '@aerogel/plugin-solid': '*' } },
        { dependencies: { '@aerogel/plugin-local-first': '*' } },
    ])('is injected in apps using soukai with %j', async (packageJson) => {
        // Act
        const { html, optimizedDependencies } = await loadApp(packageJson);

        // Assert
        expect(html).toContain('soukai-bis/patch-zod');
        expect(optimizedDependencies).toContain('soukai-bis/patch-zod');
    });

    it('is not injected in apps without soukai', async () => {
        // Act
        const { html, optimizedDependencies } = await loadApp({ dependencies: { '@aerogel/core': '*' } });

        // Assert
        expect(html).not.toContain('soukai-bis');
        expect(optimizedDependencies).not.toContain('soukai-bis/patch-zod');
    });

    it('is injected in libraries', async () => {
        // Act
        const { html, optimizedDependencies } = await loadApp({}, { lib: true });

        // Assert
        expect(html).toContain('soukai-bis/patch-zod');
        expect(optimizedDependencies).toContain('soukai-bis/patch-zod');
    });

    async function loadApp(packageJson: object, options: Options = {}) {
        const root = mkdtempSync(join(tmpdir(), 'aerogel-patch-zod-'));

        onTestFinished(() => rmSync(root, { recursive: true, force: true }));
        writeFileSync(join(root, 'package.json'), JSON.stringify(packageJson));

        const server = await createServer({
            root,
            configFile: false,
            logLevel: 'silent',
            optimizeDeps: { noDiscovery: true },
            server: { middlewareMode: true, ws: false },
            plugins: [Aerogel({ generateIcons: false, ...options })],
        });

        onTestFinished(() => server.close());

        return {
            html: await server.transformIndexHtml('/index.html', '<html><head></head><body></body></html>'),
            optimizedDependencies: server.config.optimizeDeps.include ?? [],
        };
    }
});
