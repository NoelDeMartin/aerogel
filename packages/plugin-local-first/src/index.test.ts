import { UI } from '@aerogel/core';
import type { UIComponent } from '@aerogel/core';
import { mock } from '@noeldemartin/testing';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createApp } from 'vue';

import CloudSetup from './components/CloudSetup.vue';
import localFirst, { Cloud } from './index';

vi.mock('@aerogel/core', async () => {
    const core = (await vi.importActual('@aerogel/core')) as object;

    return {
        ...core,
        bootServices: vi.fn(),
    };
});

describe('Local-first plugin', () => {
    it('Registers default cloud-setup component', async () => {
        // Act
        await localFirst().install(createApp({}), {});

        // Assert
        expect(UI.resolveComponent('cloud-setup')).toBe(CloudSetup);
    });

    it('Preserves custom cloud-setup component', async () => {
        // Arrange
        const customCloudSetup = mock<UIComponent>();

        UI.registerComponent('cloud-setup', customCloudSetup);

        // Act
        await localFirst().install(createApp({}), {});

        // Assert
        expect(UI.resolveComponent('cloud-setup')).toBe(customCloudSetup);
    });

    it('Configures error limits', async () => {
        // Act
        await localFirst({ maxErrors: 20, maxExternalErrors: 30 }).install(createApp({}), {});

        // Assert
        expect(Cloud.maxErrors).toBe(20);
        expect(Cloud.maxExternalErrors).toBe(30);
    });
});
