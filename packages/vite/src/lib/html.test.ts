import type { AppBanner } from '@aerogel/vite/lib/banner';
import type { AppInfo } from '@aerogel/vite/lib/options';
import { formatCodeBlock } from '@noeldemartin/utils';
import { describe, expect, it, vi } from 'vite-plus/test';

import { renderHTML } from './html';

describe('HTML helpers', () => {
    const app: AppInfo = {
        name: 'My App',
        namespace: 'my-app',
        root: '/var/www',
        version: '0.1.0',
        basePath: '/site/',
        cacheDir: 'node_modules/.vite',
        themeColor: { light: '#654321', dark: '#123456' },
        sourceHash: '123456',
        additionalManifestEntries: [],
    };
    const banner: AppBanner = {
        sourcePath: '/var/www/src/assets/img/icon.svg',
        fileName: 'banner.png',
        mediaType: 'image/png',
        background: '#fed7d7',
        custom: false,
    };

    it('Evaluates app info', () => {
        // Arrange
        const html = '<title>{{ app.name }}</title>';
        const expected = '<title>My App</title>';

        // Act
        const actual = renderHTML(html, '/var/www/index.html', app);

        // Assert
        expect(actual).toEqual(expected);
    });

    it('Evaluates asset helpers', () => {
        // Arrange
        const html = `
            {{ css('./inline-styles.css') }}
            {{ js('./inline-script.js') }}
            {{ svg('./inline-svg.svg') }}
        `;
        const expected = `
            <style>file-source[/var/www/inline-styles.css]</style>
            <script>file-source[/var/www/inline-script.js]</script>
            file-source[/var/www/inline-svg.svg]
        `;

        // Act
        const actual = renderHTML(html, '/var/www/index.html', app);

        // Assert
        expect(actual).toEqual(expected);
    });

    it('Evaluates meta helpers', () => {
        // Arrange
        const html = `
            {{ favicons() }}
            {{ socialMeta() }}
        `;
        const socialApp: AppInfo = {
            ...app,
            description: 'Track "movies" & shows',
            baseUrl: 'https://example.com/site',
            banner,
        };
        const expected = formatCodeBlock(`
            <link rel="apple-touch-icon" sizes="180x180" href="/site/apple-touch-icon-180x180.png" />
            <link rel="icon" type="image/png" sizes="96x96" href="/site/favicon-96x96.png"  />
            <link rel="icon" type="image/svg+xml" sizes="any" href="/site/favicon.svg" />
            <link rel="shortcut icon" href="/site/favicon.ico" />


            <meta name="apple-mobile-web-app-title" content="My App" />
            <meta name="application-name" content="My App" />

            <meta name="msapplication-TileColor" content="#654321" />
            <meta name="theme-color" media="(prefers-color-scheme: light)" content="#654321" />
            <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#123456" />

            <meta property="og:title" content="My App" />
            <meta property="og:site_name" content="My App" />
            <meta property="og:type" content="website" />
            <meta property="og:url" content="https://example.com/site" />

            <meta property="og:description" content="Track &quot;movies&quot; &amp; shows" />
            <meta name="description" content="Track &quot;movies&quot; &amp; shows" />


            <meta property="og:image" content="https://example.com/site/banner.png?v=HASH" />
            <meta property="og:image:type" content="image/png" />
            <meta property="og:image:width" content="1200" />
            <meta property="og:image:height" content="630" />
            <meta property="og:image:alt" content="My App" />
            <meta name="twitter:card" content="summary_large_image" />
        `);

        // Act
        const actual = renderHTML(html, '/var/www/index.html', socialApp).replace(/v=[0-9a-f]{8}/, 'v=HASH');

        // Assert
        expect(formatCodeBlock(actual)).toEqual(expected);
    });

    it('Omits banners from social meta without a base url', () => {
        // Arrange
        const socialApp: AppInfo = { ...app, banner };

        vi.spyOn(console, 'warn').mockImplementation(() => {});

        // Act
        const actual = renderHTML('{{ socialMeta() }}', '/var/www/index.html', socialApp);

        // Assert
        expect(actual).toContain('<meta name="twitter:card" content="summary" />');
        expect(actual).not.toContain('og:image');
    });

    it('Evaluates splash helper', () => {
        // Act
        const actual = renderHTML(
            "{{ splash({ icon: './icon.svg', delay: 42, minDuration: 23 }) }}",
            '/var/www/index.html',
            app,
        );

        // Assert
        expect(actual).toContain('<div id="splash" role="status" aria-label="Loading" data-min-duration="23">');
        expect(actual).toContain('<div class="splash-icon">file-source[/var/www/icon.svg]</div>');
        expect(actual).toContain('localStorage.getItem("my-app:ui")');
        expect(actual).toContain('}, 42);');
    });

    it('Evaluates splash helper with custom templates', () => {
        // Act
        const actual = renderHTML("{{ splash({ template: './splash/template.html' }) }}", '/var/www/index.html', app);

        // Assert
        expect(actual).toContain('<div class="splash-content">file-source[/var/www/splash/template.html]</div>');
        expect(actual).not.toContain('class="splash-loader"');
    });

    it('Preserves special replacement patterns', () => {
        // Act
        const actual = renderHTML("<p>{{ '$& $1' }}</p>", '/var/www/index.html', app);

        // Assert
        expect(actual).toEqual('<p>$& $1</p>');
    });
});
