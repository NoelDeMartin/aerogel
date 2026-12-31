import { translateWithDefault } from '@aerogel/core/lang';
import Keyboard from '@aerogel/core/services/Keyboard';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';
import { nextTick } from 'vue';

import KeyboardShortcuts from './KeyboardShortcuts.vue';

describe('KeyboardShortcuts', () => {
    beforeEach(() => void (Keyboard.singleKeyShortcuts = true));

    it('follows shortcuts registered after mounting', async () => {
        // Arrange
        const wrapper = mountSetting();

        expect(wrapper.find('[role="switch"]').exists()).toBe(false);

        // Act - Register
        const offFirst = Keyboard.on('s', vi.fn());
        const offSecond = Keyboard.on('s', vi.fn());

        await nextTick();

        // Assert - Register
        expect(wrapper.find('[role="switch"]').exists()).toBe(true);

        // Act - Unregister
        offFirst();
        offSecond();
        await nextTick();

        // Assert - Unregister
        expect(wrapper.find('[role="switch"]').exists()).toBe(false);
    });

    it('ignores shortcuts with modifiers', () => {
        onTestFinished(Keyboard.on('ctrl+k', vi.fn()));

        expect(mountSetting().find('[role="switch"]').exists()).toBe(false);
    });

    it('can be enabled again without registered shortcuts', async () => {
        // Arrange
        Keyboard.singleKeyShortcuts = false;

        const wrapper = mountSetting();

        // Act
        await wrapper.find('[role="switch"]').trigger('click');

        // Assert
        expect(Keyboard.singleKeyShortcuts).toBe(true);
        expect(wrapper.find('[role="switch"]').exists()).toBe(true);
    });

    function mountSetting() {
        return mount(KeyboardShortcuts, {
            global: { mocks: { $keyboard: Keyboard, $td: translateWithDefault } },
        });
    }
});
