import { randomBytes } from 'node:crypto';

import type { AppInfo } from '@aerogel/vite/lib/options';
import { vol } from 'memfs';
import sharp from 'sharp';
import type { Rollup } from 'vite';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { BANNER_HEIGHT, BANNER_WIDTH, generateBannerAsset, getBannerUrl, resolveBanner } from './banner';

vi.mock('fs', async () => {
    const { fs } = await import('memfs');

    return { ...fs, default: fs };
});

describe('Banner', () => {
    const iconPath = '/app/src/assets/img/icon.svg';
    const iconSVG =
        '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" /></svg>';
    const emitFile = vi.fn();
    const context = { emitFile } as unknown as Rollup.PluginContext;

    beforeEach(() => {
        vi.restoreAllMocks();
        emitFile.mockReset();
        vol.reset();
        vol.fromJSON({ [iconPath]: iconSVG });
    });

    it.each([
        { files: ['svg', 'png', 'jpg', 'jpeg'], source: 'banner.svg', fileName: 'banner.png', mediaType: 'image/png' },
        { files: ['png', 'jpg', 'jpeg'], source: 'banner.png', fileName: 'banner.png', mediaType: 'image/png' },
        { files: ['jpg', 'jpeg'], source: 'banner.jpg', fileName: 'banner.jpg', mediaType: 'image/jpeg' },
        { files: ['jpeg'], source: 'banner.jpeg', fileName: 'banner.jpg', mediaType: 'image/jpeg' },
    ])('Prefers $source with custom banners in $files', ({ files, source, fileName, mediaType }) => {
        // Arrange
        const app = createApp();

        files.forEach((extension) => vol.writeFileSync(`/app/src/assets/img/banner.${extension}`, ''));

        // Act
        resolveBanner(app, {});

        // Assert
        expect(app.banner).toMatchObject({
            sourcePath: `/app/src/assets/img/${source}`,
            fileName,
            mediaType,
            custom: true,
        });
    });

    it('Falls back to the app icon', () => {
        // Arrange
        const app = createApp();

        // Act
        resolveBanner(app, {});

        // Assert
        expect(app.banner).toMatchObject({
            sourcePath: iconPath,
            fileName: 'banner.png',
            mediaType: 'image/png',
            custom: false,
        });
    });

    it('Does not resolve disabled banners', () => {
        const app = createApp();

        resolveBanner(app, { banner: false });

        expect(app.banner).toBeUndefined();
    });

    it('Does not resolve banners without a source', () => {
        const app = createApp({ baseIconPath: undefined });

        resolveBanner(app, {});

        expect(app.banner).toBeUndefined();
    });

    it('Resolves the background from options, theme color, and default', () => {
        // Arrange
        const themeColor = { light: '#654321', dark: '#123456' };
        const optionsApp = createApp({ themeColor });
        const themeApp = createApp({ themeColor });
        const defaultApp = createApp();

        // Act
        resolveBanner(optionsApp, { banner: { background: '#abcdef' } });
        resolveBanner(themeApp, {});
        resolveBanner(defaultApp, {});

        // Assert
        expect(optionsApp.banner?.background).toEqual('#abcdef');
        expect(themeApp.banner?.background).toEqual('#654321');
        expect(defaultApp.banner?.background).toEqual('#ffffff');
    });

    it.each(['https://example.com/site', 'https://example.com/site/'])('Gets banner url using %s', (baseUrl) => {
        const app = createApp({ baseUrl });

        resolveBanner(app, {});

        expect(getBannerUrl(app)).toMatch(/^https:\/\/example\.com\/site\/banner\.png\?v=[0-9a-f]{8}$/);
    });

    it('Changes the banner url with the background and the image', () => {
        // Arrange
        const app = createApp({ baseUrl: 'https://example.com' });

        // Act
        resolveBanner(app, { banner: { background: '#111111' } });

        const originalUrl = getBannerUrl(app);

        resolveBanner(app, { banner: { background: '#222222' } });

        const backgroundUrl = getBannerUrl(app);

        vol.writeFileSync(iconPath, iconSVG.replace('<rect', '<rect fill="red"'));

        const imageUrl = getBannerUrl(app);

        // Assert
        expect(new Set([originalUrl, backgroundUrl, imageUrl]).size).toBe(3);
    });

    it('Emits banner assets', async () => {
        // Arrange
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const app = createApp({ baseUrl: 'https://example.com' });

        resolveBanner(app, {});

        // Act
        await generateBannerAsset(context, app);

        // Assert
        expect(warn).not.toHaveBeenCalled();
        expect(emitFile).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ type: 'asset', fileName: 'banner.png' }),
        );

        const metadata = await sharp(emitFile.mock.calls[0]?.[0].source).metadata();

        expect(metadata).toMatchObject({ format: 'png', width: BANNER_WIDTH, height: BANNER_HEIGHT });
    });

    it('Warns about missing base urls only when getting the banner url', async () => {
        // Arrange
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const app = createApp();

        resolveBanner(app, {});

        // Act - Generate asset
        await generateBannerAsset(context, app);

        // Assert - Generate asset
        expect(warn).not.toHaveBeenCalled();
        expect(emitFile).not.toHaveBeenCalled();

        // Act - Get url
        const url = getBannerUrl(app);

        // Assert - Get url
        expect(url).toBeNull();
        expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('baseUrl'));
    });

    it('Warns about large banners', async () => {
        // Arrange
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const app = createApp({ baseUrl: 'https://example.com' });
        const noise = await sharp(randomBytes(BANNER_WIDTH * BANNER_HEIGHT * 3), {
            raw: { width: BANNER_WIDTH, height: BANNER_HEIGHT, channels: 3 },
        })
            .png()
            .toBuffer();

        vol.writeFileSync('/app/src/assets/img/banner.png', noise);
        resolveBanner(app, {});

        // Act
        await generateBannerAsset(context, app);

        // Assert
        expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('WhatsApp'));
        expect(emitFile).toHaveBeenCalledOnce();
    });

    function createApp(overrides: Partial<AppInfo> = {}): AppInfo {
        return {
            name: 'My App',
            namespace: 'my-app',
            root: '/app',
            version: '0.1.0',
            basePath: '/',
            cacheDir: 'node_modules/.vite',
            sourceHash: '123456',
            additionalManifestEntries: [],
            baseIconPath: iconPath,
            ...overrides,
        };
    }
});
