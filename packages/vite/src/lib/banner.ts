import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { rasterizeImage } from '@aerogel/vite/lib/icons';
import { DEFAULT_THEME_COLOR } from '@aerogel/vite/lib/options';
import type { AppInfo, Options } from '@aerogel/vite/lib/options';
import { md5 } from '@noeldemartin/utils';
import type { Connect, Rollup } from 'vite';

const BANNER_SOURCE_PATHS = ['svg', 'png', 'jpg', 'jpeg'].map((extension) => `src/assets/img/banner.${extension}`);
const ICON_SCALE = 0.6;
const WHATSAPP_MAX_FILE_SIZE = 600_000;

async function renderBanner(banner: AppBanner): Promise<Buffer> {
    const { default: sharp } = await import('sharp');
    const source = readFileSync(banner.sourcePath);
    const iconSize = Math.round(BANNER_HEIGHT * ICON_SCALE);
    const content = banner.custom
        ? await rasterizeImage(source, BANNER_WIDTH, BANNER_HEIGHT, 'cover')
        : await rasterizeImage(source, iconSize, iconSize);
    const image = sharp({
        create: { width: BANNER_WIDTH, height: BANNER_HEIGHT, channels: 3, background: banner.background },
    }).composite([{ input: content, gravity: 'center' }]);

    return banner.mediaType === 'image/jpeg' ? image.jpeg({ quality: 85 }).toBuffer() : image.png().toBuffer();
}

export const BANNER_WIDTH = 1200;
export const BANNER_HEIGHT = 630;

export interface AppBanner {
    sourcePath: string;
    fileName: string;
    mediaType: string;
    background: string;
    custom: boolean;
}

export function resolveBanner(app: AppInfo, options: Options): void {
    if (options.banner === false) {
        return;
    }

    const customPath = BANNER_SOURCE_PATHS.map((path) => resolve(app.root, path)).find((path) => existsSync(path));
    const sourcePath = customPath ?? app.baseIconPath;

    if (!sourcePath) {
        return;
    }

    const isJPEG = /\.jpe?g$/.test(sourcePath);

    app.banner = {
        sourcePath,
        fileName: isJPEG ? 'banner.jpg' : 'banner.png',
        mediaType: isJPEG ? 'image/jpeg' : 'image/png',
        background: options.banner?.background ?? app.themeColor?.light ?? DEFAULT_THEME_COLOR,
        custom: !!customPath,
    };
}

export function getBannerUrl(app: AppInfo): string | null {
    if (!app.banner) {
        return null;
    }

    if (!app.baseUrl) {
        // oxlint-disable-next-line no-console
        console.warn(
            'It was not possible to add a banner to the social meta tags because the baseUrl ' +
                'is missing, to remove this warning add a `baseUrl` option in the Aerogel ' +
                'vite plugin options, set the AEROGEL_BASE_URL environment variable, or disable the `banner` option.',
        );

        return null;
    }

    const { sourcePath, fileName, background } = app.banner;
    const cacheBustingHash = md5(readFileSync(sourcePath).toString('base64') + background).slice(0, 8);
    const baseUrl = app.baseUrl.endsWith('/') ? app.baseUrl : `${app.baseUrl}/`;

    return `${baseUrl}${fileName}?v=${cacheBustingHash}`;
}

export async function generateBannerAsset(context: Rollup.PluginContext, app: AppInfo): Promise<void> {
    if (!app.banner || !app.baseUrl) {
        return;
    }

    const source = await renderBanner(app.banner);

    if (source.length > WHATSAPP_MAX_FILE_SIZE) {
        // oxlint-disable-next-line no-console
        console.warn(
            `The banner is ${Math.ceil(source.length / 1000)}KB, but WhatsApp may ignore images over ` +
                `${WHATSAPP_MAX_FILE_SIZE / 1000}KB. Use a simpler image, or a .jpg file for photographs.`,
        );
    }

    context.emitFile({ type: 'asset', fileName: app.banner.fileName, source });
}

export function bannerMiddleware(app: AppInfo): Connect.NextHandleFunction {
    return (request, response, next) => {
        const banner = app.banner;

        if (!banner || request.url?.split('?')[0] !== `${app.basePath}${banner.fileName}`) {
            next();

            return;
        }

        renderBanner(banner)
            .then((source) => {
                response.statusCode = 200;
                response.setHeader('Content-Type', banner.mediaType);
                response.end(source);
            })
            .catch(next);
    };
}
