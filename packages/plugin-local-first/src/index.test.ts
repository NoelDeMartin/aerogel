import { UI } from '@aerogel/core';
import type { UIComponent } from '@aerogel/core';
import { mock } from '@noeldemartin/testing';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createApp } from 'vue';

import SyncSetup from './components/SyncSetup.vue';
import localFirst, { LocalFirst } from './index';

vi.mock('@aerogel/core', async () => {
    const core = (await vi.importActual('@aerogel/core')) as object;

    return {
        ...core,
        bootServices: vi.fn(),
    };
});

describe('Local-first plugin', () => {
    it('Registers default sync-setup component', async () => {
        // Act
        await localFirst().install(createApp({}), {});

        // Assert
        expect(UI.resolveComponent('sync-setup')).toBe(SyncSetup);
    });

    it('Preserves custom sync-setup component', async () => {
        // Arrange
        const customSyncSetup = mock<UIComponent>();

        UI.registerComponent('sync-setup', customSyncSetup);

        // Act
        await localFirst().install(createApp({}), {});

        // Assert
        expect(UI.resolveComponent('sync-setup')).toBe(customSyncSetup);
    });

    it('Configures error limits', async () => {
        // Act
        await localFirst({ maxErrors: 20, maxExternalErrors: 30 }).install(createApp({}), {});

        // Assert
        expect(LocalFirst.maxErrors).toBe(20);
        expect(LocalFirst.maxExternalErrors).toBe(30);
    });
});
