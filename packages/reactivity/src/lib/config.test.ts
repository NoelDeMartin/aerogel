import { getReactivityConfig, setReactivityConfig } from '@aerogel/reactivity/lib/config';
import { describe, expect, it, vi } from 'vite-plus/test';

describe('Reactivity config', () => {
    const defaultConfig = getReactivityConfig();

    it('Updates partial options and preserves unspecified ones', () => {
        // Arrange
        const reportError = vi.fn();

        // Act
        setReactivityConfig({
            reportError,
            indexedDBSnapshotsEnabled: false,
            syncRefreshInterval: 0,
        });

        // Assert
        expect(getReactivityConfig()).toEqual({
            ...defaultConfig,
            reportError,
            indexedDBSnapshotsEnabled: false,
            syncRefreshInterval: 0,
        });
    });

    it('Supports clearing nullable options and ignores undefined values', () => {
        // Act
        setReactivityConfig({
            computedModelsCache: null,
            createModelsWorker: null,
            syncRefreshInterval: undefined,
        });

        // Assert
        expect(getReactivityConfig().computedModelsCache).toBeNull();
        expect(getReactivityConfig().createModelsWorker).toBeNull();
        expect(getReactivityConfig().syncRefreshInterval).toEqual(defaultConfig.syncRefreshInterval);
    });

    it('Returns a snapshot copy from getReactivityConfig', () => {
        // Act
        const snapshot = getReactivityConfig();

        (snapshot as { syncRefreshInterval: number }).syncRefreshInterval = 9999;

        // Assert
        expect(getReactivityConfig().syncRefreshInterval).toEqual(defaultConfig.syncRefreshInterval);
    });
});
