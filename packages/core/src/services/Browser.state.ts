import { defineServiceState } from '@aerogel/core/services/utils';

const hasNavigator = typeof navigator !== 'undefined';

export const HOVER_MEDIA_QUERY = '(hover: hover)';

export default defineServiceState({
    name: 'browser',
    initialState: () => ({
        online: false,
        supportsHover: globalThis.matchMedia?.(HOVER_MEDIA_QUERY).matches ?? true,
        supportsSharing: hasNavigator && 'share' in navigator,
        supportsWakeLocking: hasNavigator && 'wakeLock' in navigator,
    }),
});
