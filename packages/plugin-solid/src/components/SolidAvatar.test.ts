import Solid from '@aerogel/plugin-solid/services/Solid';
import SolidFake from '@aerogel/plugin-solid/services/Solid.fake';
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vite-plus/test';

import SolidAvatar from './SolidAvatar.vue';

describe('SolidAvatar', () => {
    it('falls back to user initials when avatar image fails to load', async () => {
        // Arrange
        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockResolvedValue(null);

        const wrapper = mount(SolidAvatar, {
            props: {
                user: SolidFake.fakeProfile('Alice Smith', {
                    avatarUrl: 'https://alice.example/avatar.png',
                }),
            },
        });

        await vi.waitFor(() => expect(wrapper.find('img').exists()).toBe(true));

        // Act
        await wrapper.find('img').trigger('error');

        // Assert
        expect(wrapper.find('img').exists()).toBe(false);
        expect(wrapper.text().trim()).toBe('AS');
    });

    it('falls back to anonymous icon when avatar fails and user has no name', async () => {
        // Arrange
        vi.spyOn(Solid.requireInstance(), 'readFileIfExists').mockResolvedValue(null);

        const wrapper = mount(SolidAvatar, {
            props: {
                user: SolidFake.fakeProfile('', {
                    avatarUrl: 'https://alice.example/avatar.png',
                }),
            },
        });

        await vi.waitFor(() => expect(wrapper.find('img').exists()).toBe(true));

        // Act
        await wrapper.find('img').trigger('error');

        // Assert
        expect(wrapper.find('img').exists()).toBe(false);
        expect(wrapper.find('svg').exists()).toBe(true);
    });
});
