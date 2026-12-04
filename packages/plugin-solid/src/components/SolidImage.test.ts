import { Events } from '@aerogel/core';
import Solid from '@aerogel/plugin-solid/services/Solid';
import { PromisedValue } from '@noeldemartin/utils';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { h, nextTick } from 'vue';

import SolidImage from './SolidImage.vue';

describe('SolidImage', () => {
    let objectUrls: number;

    beforeEach(() => {
        objectUrls = 0;

        vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++objectUrls}`);
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    });

    it('renders loaded blob url and forwards attributes to img', async () => {
        // Arrange
        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockResolvedValue(new Blob(['image']));

        const wrapper = mount(SolidImage, {
            props: {
                src: 'https://alice.example/avatar.png',
                alt: 'Alice',
                class: 'size-12 rounded-full',
            },
        });

        // Act & Assert
        await vi.waitFor(() => {
            const img = wrapper.find('img');

            expect(img.exists()).toBe(true);
            expect(img.attributes('src')).toBe('blob:1');
            expect(img.attributes('alt')).toBe('Alice');
            expect(img.classes()).toContain('size-12');
            expect(img.classes()).toContain('rounded-full');
        });
    });

    it('falls back to placeholder UI and emits error when image fails to load', async () => {
        // Arrange
        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockResolvedValue(null);

        const wrapper = mount(SolidImage, {
            props: {
                src: 'https://alice.example/avatar.png',
                alt: 'Alice',
                class: 'size-12 rounded-full',
            },
        });

        await vi.waitFor(() =>
            expect(wrapper.find('img').attributes('src')).toBe('https://alice.example/avatar.png'),
        );

        // Act
        await wrapper.find('img').trigger('error');

        // Assert
        expect(wrapper.emitted('error')).toHaveLength(1);
        expect(wrapper.find('img').exists()).toBe(false);

        const placeholder = wrapper.find('div[aria-hidden="true"]');

        expect(placeholder.exists()).toBe(true);
        expect(placeholder.classes()).toContain('size-12');
        expect(placeholder.classes()).toContain('rounded-full');
        expect(placeholder.find('svg').exists()).toBe(true);
    });

    it('renders placeholder UI while loading and when src is missing', async () => {
        // Arrange
        const read = new PromisedValue<Blob | null>();

        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockReturnValue(read);

        const wrapper = mount(SolidImage, {
            props: {
                src: 'https://alice.example/avatar.png',
                class: 'size-12',
            },
        });

        // Assert - loading state
        expect(wrapper.find('img').exists()).toBe(false);
        expect(wrapper.find('div[aria-hidden="true"] svg').exists()).toBe(true);

        // Act - missing src
        await wrapper.setProps({ src: undefined });

        // Assert - missing state
        expect(wrapper.find('img').exists()).toBe(false);
        expect(wrapper.find('div[aria-hidden="true"] svg').exists()).toBe(true);
    });

    it('renders custom fallback slot on error', async () => {
        // Arrange
        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockResolvedValue(null);

        const wrapper = mount(SolidImage, {
            props: {
                src: 'https://alice.example/avatar.png',
            },
            slots: {
                fallback: ({ failed }: { failed: boolean }) =>
                    h('span', { class: 'custom-fallback' }, failed ? 'Failed' : 'Pending'),
            },
        });

        await vi.waitFor(() => expect(wrapper.find('img').exists()).toBe(true));

        // Act
        await wrapper.find('img').trigger('error');

        // Assert
        expect(wrapper.find('img').exists()).toBe(false);
        expect(wrapper.find('.custom-fallback').text()).toBe('Failed');
    });

    it('resets error state when src changes', async () => {
        // Arrange
        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockResolvedValue(null);

        const wrapper = mount(SolidImage, {
            props: { src: 'https://alice.example/avatar.png' },
        });

        await vi.waitFor(() =>
            expect(wrapper.find('img').attributes('src')).toBe('https://alice.example/avatar.png'),
        );

        await wrapper.find('img').trigger('error');
        await nextTick();

        expect(wrapper.find('img').exists()).toBe(false);

        // Act
        await wrapper.setProps({ src: 'https://alice.example/new-avatar.png' });

        // Assert
        await vi.waitFor(() =>
            expect(wrapper.find('img').attributes('src')).toBe('https://alice.example/new-avatar.png'),
        );
    });

    it('resets error state when file is re-uploaded', async () => {
        // Arrange
        const readFileIfExists = vi
            .spyOn(Solid.requireInstance(), 'readFileIfExists')
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(new Blob(['updated']));

        const url = 'https://alice.example/avatar.png';
        const wrapper = mount(SolidImage, {
            props: { src: url },
        });

        await vi.waitFor(() => expect(wrapper.find('img').attributes('src')).toBe(url));

        await wrapper.find('img').trigger('error');
        await nextTick();

        expect(wrapper.find('img').exists()).toBe(false);

        // Act
        await Events.emit('solid:file-uploaded', { url });

        // Assert
        await vi.waitFor(() => expect(wrapper.find('img').attributes('src')).toBe('blob:1'));

        expect(readFileIfExists).toHaveBeenCalledTimes(2);
    });
});
