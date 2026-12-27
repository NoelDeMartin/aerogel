import { BANNER_HEIGHT, BANNER_WIDTH, getBannerUrl } from '@aerogel/vite/lib/banner';
import { ICONS } from '@aerogel/vite/lib/icons';
import { DEFAULT_THEME_COLOR } from '@aerogel/vite/lib/options';
import type { AppInfo } from '@aerogel/vite/lib/options';
import { escapeHtmlEntities } from '@noeldemartin/utils';
import Mustache from 'mustache';

import splashHTML from '../templates/splash.html';

const DEFAULT_SPLASH_DELAY = 3000;
const DEFAULT_SPLASH_MIN_DURATION = 800;

function bannerMeta(app: AppInfo): string {
    const url = getBannerUrl(app);

    if (!app.banner || !url) {
        return '<meta name="twitter:card" content="summary" />';
    }

    return `
        <meta property="og:image" content="${escapeHtmlEntities(url)}" />
        <meta property="og:image:type" content="${app.banner.mediaType}" />
        <meta property="og:image:width" content="${BANNER_WIDTH}" />
        <meta property="og:image:height" content="${BANNER_HEIGHT}" />
        <meta property="og:image:alt" content="${escapeHtmlEntities(app.name)}" />
        <meta name="twitter:card" content="summary_large_image" />
    `;
}

function themeColorMeta(app: AppInfo): string {
    const { light, dark } = app.themeColor ?? { light: DEFAULT_THEME_COLOR, dark: DEFAULT_THEME_COLOR };

    if (light === dark) {
        return `
            <meta name="msapplication-TileColor" content="${light}" />
            <meta name="theme-color" content="${light}" />
        `;
    }

    return `
        <meta name="msapplication-TileColor" content="${light}" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="${light}" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="${dark}" />
    `;
}

export interface HTMLEvalScope {
    app: AppInfo;
    readFile(path: string): string;
    renderFile(path: string): string;
}

export interface SplashOptions {
    icon?: string;
    template?: string;
    delay?: number;
    minDuration?: number;
}

export function css(this: HTMLEvalScope, path: string): string {
    return `<style>${this.readFile(path)}</style>`;
}

export function favicons(this: HTMLEvalScope): string {
    return `
        <link rel="apple-touch-icon" sizes="180x180" href="${this.app.basePath}${ICONS.appleTouch.fileName}" />
        <link rel="icon" type="image/png" sizes="96x96" href="${this.app.basePath}${ICONS.faviconPNG.fileName}"  />
        <link rel="icon" type="image/svg+xml" sizes="any" href="${this.app.basePath}${ICONS.faviconSVG.fileName}" />
        <link rel="shortcut icon" href="${this.app.basePath}${ICONS.favicon.fileName}" />
    `;
}

export function js(this: HTMLEvalScope, path: string): string {
    return `<script>${this.readFile(path)}</script>`;
}

export function socialMeta(this: HTMLEvalScope): string {
    const name = escapeHtmlEntities(this.app.name);
    const description = this.app.description && escapeHtmlEntities(this.app.description);
    const urlMeta = this.app.baseUrl && `<meta property="og:url" content="${escapeHtmlEntities(this.app.baseUrl)}" />`;
    const descriptionMeta =
        description &&
        `
        <meta property="og:description" content="${description}" />
        <meta name="description" content="${description}" />
        `;

    return `
        <meta name="apple-mobile-web-app-title" content="${name}" />
        <meta name="application-name" content="${name}" />
        ${themeColorMeta(this.app)}
        <meta property="og:title" content="${name}" />
        <meta property="og:site_name" content="${name}" />
        <meta property="og:type" content="website" />
        ${urlMeta ?? ''}
        ${descriptionMeta ?? ''}
        ${bannerMeta(this.app)}
    `;
}

export function originTrials(): string {
    const values = process.env.ORIGIN_TRIALS && String(process.env.ORIGIN_TRIALS).trim();

    if (!values) {
        return '';
    }

    return values
        .split(',')
        .map((value) => `<meta http-equiv="origin-trial" content="${value}">`)
        .join('\n');
}

export function splash(this: HTMLEvalScope, options: SplashOptions = {}): string {
    const icon = options.icon && this.readFile(options.icon);
    const content = options.template
        ? this.renderFile(options.template)
        : `<div class="splash-loader">${icon ? `<div class="splash-icon">${icon}</div>` : ''}</div>`;

    return Mustache.render(splashHTML, {
        content,
        size: icon || options.template ? 'min(240px, 60vw)' : '3rem',
        delay: options.delay ?? DEFAULT_SPLASH_DELAY,
        minDuration: options.minDuration ?? DEFAULT_SPLASH_MIN_DURATION,
        storageKey: JSON.stringify(`${this.app.namespace}:ui`),
    });
}

export function svg(this: HTMLEvalScope, path: string): string {
    return this.readFile(path);
}
