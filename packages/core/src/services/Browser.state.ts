import { defineServiceState } from '@aerogel/core/services/utils';

const hasNavigator = typeof navigator !== 'undefined';

export const HOVER_MEDIA_QUERY = '(hover: hover)';
export const REDUCED_MOTION_MEDIA_QUERY = '(prefers-reduced-motion: reduce)';

export default defineServiceState({
    name: 'browser',
    initialState: () => ({
        online: false,
        prefersReducedMotion: globalThis.matchMedia?.(REDUCED_MOTION_MEDIA_QUERY).matches ?? false,
        supportsHover: globalThis.matchMedia?.(HOVER_MEDIA_QUERY).matches ?? true,
        supportsSharing: hasNavigator && 'share' in navigator,
        supportsWakeLocking: hasNavigator && 'wakeLock' in navigator,
    }),
});
