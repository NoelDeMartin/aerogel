import Solid from '@aerogel/plugin-solid/services/Solid';
import SolidFake from '@aerogel/plugin-solid/services/Solid.fake';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { h, nextTick } from 'vue';
import type { Component } from 'vue';

import SolidAvatar from './SolidAvatar.vue';
import { mountComponent } from './testing/helpers';
import type { MountedComponent } from './testing/helpers';

describe('SolidAvatar', () => {
    let mountedApps: MountedComponent[] = [];

    beforeEach(() => {
        mountedApps.forEach((mounted) => mounted.unmount());
        mountedApps = [];
    });

    it('falls back to user initials when avatar image fails to load', async () => {
        // Arrange
        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockResolvedValue(null);

        const { container } = mount({
            render: () =>
                h(SolidAvatar, {
                    user: SolidFake.fakeProfile('Alice Smith', {
                        avatarUrl: 'https://alice.example/avatar.png',
                    }),
                }),
        });

        await vi.waitFor(() => expect(container.querySelector('img')).not.toBeNull());

        // Act
        container.querySelector('img')?.dispatchEvent(new Event('error'));
        await nextTick();

        // Assert
        expect(container.querySelector('img')).toBeNull();
        expect(container.textContent?.trim()).toBe('AS');
    });

    it('falls back to anonymous icon when avatar fails and user has no name', async () => {
        // Arrange
        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockResolvedValue(null);

        const { container } = mount({
            render: () =>
                h(SolidAvatar, {
                    user: SolidFake.fakeProfile('', {
                        avatarUrl: 'https://alice.example/avatar.png',
                    }),
                }),
        });

        await vi.waitFor(() => expect(container.querySelector('img')).not.toBeNull());

        // Act
        container.querySelector('img')?.dispatchEvent(new Event('error'));
        await nextTick();

        // Assert
        expect(container.querySelector('img')).toBeNull();
        expect(container.querySelector('svg')).not.toBeNull();
    });

    function mount(component: Component): MountedComponent {
        const mounted = mountComponent(component);

        mountedApps.push(mounted);

        return mounted;
    }
});
