import { Events } from '@aerogel/core';
import Solid from '@aerogel/plugin-solid/services/Solid';
import { PromisedValue } from '@noeldemartin/utils';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { h, nextTick, ref } from 'vue';
import type { Component } from 'vue';

import SolidImage from './SolidImage.vue';
import { mountComponent } from './testing/helpers';
import type { MountedComponent } from './testing/helpers';

describe('SolidImage', () => {
    let objectUrls: number;
    let mountedApps: MountedComponent[] = [];

    beforeEach(() => {
        mountedApps.forEach((mounted) => mounted.unmount());
        mountedApps = [];
        objectUrls = 0;

        vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++objectUrls}`);
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    });

    it('renders loaded blob url and forwards attributes to img', async () => {
        // Arrange
        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockResolvedValue(new Blob(['image']));

        const { container } = mount({
            render: () =>
                h(SolidImage, {
                    src: 'https://alice.example/avatar.png',
                    alt: 'Alice',
                    class: 'size-12 rounded-full',
                }),
        });

        // Act & Assert
        await vi.waitFor(() => {
            const img = container.querySelector('img');

            expect(img).not.toBeNull();
            expect(img?.getAttribute('src')).toBe('blob:1');
            expect(img?.getAttribute('alt')).toBe('Alice');
            expect(img?.className).toContain('size-12');
            expect(img?.className).toContain('rounded-full');
        });
    });

    it('falls back to placeholder UI and emits error when image fails to load', async () => {
        // Arrange
        const onError = vi.fn();

        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockResolvedValue(null);

        const { container } = mount({
            render: () =>
                h(SolidImage, {
                    src: 'https://alice.example/avatar.png',
                    alt: 'Alice',
                    class: 'size-12 rounded-full',
                    onError,
                }),
        });

        await vi.waitFor(() =>
            expect(container.querySelector('img')?.getAttribute('src')).toBe('https://alice.example/avatar.png'),
        );

        // Act
        container.querySelector('img')?.dispatchEvent(new Event('error'));
        await nextTick();

        // Assert
        expect(onError).toHaveBeenCalledOnce();
        expect(container.querySelector('img')).toBeNull();

        const placeholder = container.querySelector('div[aria-hidden="true"]');

        expect(placeholder).not.toBeNull();
        expect(placeholder?.className).toContain('size-12');
        expect(placeholder?.className).toContain('rounded-full');
        expect(placeholder?.querySelector('svg')).not.toBeNull();
    });

    it('renders placeholder UI while loading and when src is missing', async () => {
        // Arrange
        const read = new PromisedValue<Blob | null>();

        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockReturnValue(read);

        const src = ref<string | undefined>('https://alice.example/avatar.png');
        const { container } = mount({
            render: () => h(SolidImage, { src: src.value, class: 'size-12' }),
        });

        // Assert - loading state
        expect(container.querySelector('img')).toBeNull();
        expect(container.querySelector('div[aria-hidden="true"] svg')).not.toBeNull();

        // Act - missing src
        src.value = undefined;
        await nextTick();

        // Assert - missing state
        expect(container.querySelector('img')).toBeNull();
        expect(container.querySelector('div[aria-hidden="true"] svg')).not.toBeNull();
    });

    it('renders custom fallback slot on error', async () => {
        // Arrange
        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockResolvedValue(null);

        const { container } = mount({
            render: () =>
                h(
                    SolidImage,
                    { src: 'https://alice.example/avatar.png' },
                    {
                        fallback: ({ failed }: { failed: boolean }) =>
                            h('span', { class: 'custom-fallback' }, failed ? 'Failed' : 'Pending'),
                    },
                ),
        });

        await vi.waitFor(() => expect(container.querySelector('img')).not.toBeNull());

        // Act
        container.querySelector('img')?.dispatchEvent(new Event('error'));
        await nextTick();

        // Assert
        expect(container.querySelector('img')).toBeNull();
        expect(container.querySelector('.custom-fallback')?.textContent).toBe('Failed');
    });

    it('resets error state when src changes or file is re-uploaded', async () => {
        // Arrange
        const readFileIfExists = vi
            .spyOn(Solid.requireInstance(), 'readFileIfExists')
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(new Blob(['updated']));

        const url = 'https://alice.example/avatar.png';
        const { container } = mount({
            render: () => h(SolidImage, { src: url }),
        });

        await vi.waitFor(() => expect(container.querySelector('img')?.getAttribute('src')).toBe(url));

        container.querySelector('img')?.dispatchEvent(new Event('error'));
        await nextTick();

        expect(container.querySelector('img')).toBeNull();

        // Act
        await Events.emit('solid:file-uploaded', { url });

        // Assert
        await vi.waitFor(() => expect(container.querySelector('img')?.getAttribute('src')).toBe('blob:1'));

        expect(readFileIfExists).toHaveBeenCalledTimes(2);
    });

    function mount(component: Component): MountedComponent {
        const mounted = mountComponent(component);

        mountedApps.push(mounted);

        return mounted;
    }
});
