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
