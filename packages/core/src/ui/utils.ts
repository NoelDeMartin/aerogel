import { after } from '@noeldemartin/utils';

const MAX_SPLASH_HIDING_DURATION = 2000;

function isFiniteAnimation(animation: Animation): boolean {
    return animation.effect?.getTiming().iterations !== Infinity;
}

async function waitForSplashMinDuration(splash: HTMLElement): Promise<void> {
    const remainingTime = Number(splash.dataset.minDuration) - (Date.now() - Number(splash.dataset.shownAt));

    if (!(remainingTime > 0)) {
        return;
    }

    await after({ ms: remainingTime });
}

async function waitForTransitions(element: HTMLElement): Promise<void> {
    if (!element.getAnimations) {
        return;
    }

    await Promise.race([
        Promise.allSettled(
            element
                .getAnimations({ subtree: true })
                .filter(isFiniteAnimation)
                .map((animation) => animation.finished),
        ),
        after({ ms: MAX_SPLASH_HIDING_DURATION }),
    ]);
}

export const MOBILE_BREAKPOINT = 768;

export const Layouts = {
    Mobile: 'mobile',
    Desktop: 'desktop',
} as const;

export type Layout = (typeof Layouts)[keyof typeof Layouts];

export const ColorSchemes = {
    System: 'system',
    Light: 'light',
    Dark: 'dark',
} as const;

export type ColorScheme = (typeof ColorSchemes)[keyof typeof ColorSchemes];

export function getSystemColorScheme(): Exclude<ColorScheme, 'system'> {
    return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? ColorSchemes.Dark : ColorSchemes.Light;
}

export function getCurrentLayout(): Layout {
    if (globalThis.innerWidth > MOBILE_BREAKPOINT) {
        return Layouts.Desktop;
    }

    return Layouts.Mobile;
}

export function getBackgroundColor(): string | null {
    if (!globalThis.document || !globalThis.getComputedStyle) {
        return null;
    }

    for (const element of [document.body, document.documentElement]) {
        const color = element && getComputedStyle(element).backgroundColor;

        if (color && color !== 'transparent' && color !== 'rgba(0, 0, 0, 0)') {
            return color;
        }
    }

    return null;
}

export function setThemeColor(color: string): void {
    const metas = document.head.querySelectorAll('meta[name="theme-color"]');

    if (metas.length === 0) {
        const meta = document.createElement('meta');

        meta.name = 'theme-color';
        meta.content = color;
        document.head.append(meta);

        return;
    }

    // Override every variant (including media-specific ones), since the user may have
    // chosen a color scheme that doesn't match the system preference.
    metas.forEach((meta) => meta.setAttribute('content', color));
}

export async function hideSplash(splash: HTMLElement): Promise<void> {
    if (!splash.classList.contains('splash-visible')) {
        splash.remove();

        return;
    }

    await waitForSplashMinDuration(splash);

    splash.classList.add('splash-hiding');

    await waitForTransitions(splash);

    splash.remove();
}
