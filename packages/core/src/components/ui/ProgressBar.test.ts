import { translateWithDefault } from '@aerogel/core/lang';
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vite-plus/test';

import ProgressBar from './ProgressBar.vue';

describe('ProgressBar', () => {
    it('announces overflowing progress within the valid range', () => {
        const wrapper = mount(ProgressBar, {
            props: { progress: 1.5 },
            global: { mocks: { $td: translateWithDefault } },
        });

        expect(wrapper.attributes('aria-valuenow')).toBe('100');
        expect(wrapper.attributes('aria-valuetext')).toBe('150% complete');
    });
});
