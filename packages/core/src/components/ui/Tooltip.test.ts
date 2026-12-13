import Browser from '@aerogel/core/services/Browser';
import { mount } from '@vue/test-utils';
import { PopoverRoot, TooltipProvider, TooltipRoot } from 'reka-ui';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import Tooltip from './Tooltip.vue';

describe('Tooltip', () => {
    beforeEach(() => {
        Browser.setState({ supportsHover: true });
    });

    it('renders the trigger directly when no text or content slot is provided', () => {
        // Act
        const wrapper = mount(Tooltip, {
            props: { text: null },
            slots: { default: '<button type="button">Trigger</button>' },
        });

        // Assert
        expect(wrapper.find('button').text()).toBe('Trigger');
        expect(wrapper.findComponent(TooltipRoot).exists()).toBe(false);
        expect(wrapper.findComponent(PopoverRoot).exists()).toBe(false);
    });

    it('uses TooltipRoot with a fallback TooltipProvider when hover is supported and no provider exists', () => {
        // Act
        const wrapper = mount(Tooltip, {
            props: { text: 'More info' },
            slots: { default: '<button type="button">Trigger</button>' },
        });

        // Assert
        expect(wrapper.findComponent(TooltipProvider).exists()).toBe(true);
        expect(wrapper.findComponent(TooltipRoot).exists()).toBe(true);
        expect(wrapper.findComponent(PopoverRoot).exists()).toBe(false);
    });

    it('reuses an ancestor TooltipProvider when one is already provided', () => {
        // Act
        const wrapper = mount({
            components: { Tooltip, TooltipProvider },
            template: `
                <TooltipProvider :delay-duration="200">
                    <Tooltip text="More info">
                        <button type="button">Trigger</button>
                    </Tooltip>
                </TooltipProvider>
            `,
        });

        // Assert
        expect(wrapper.findAllComponents(TooltipProvider)).toHaveLength(1);
        expect(wrapper.findComponent(TooltipRoot).exists()).toBe(true);
    });

    it('falls back to PopoverRoot when hover is not supported', () => {
        // Arrange
        Browser.setState({ supportsHover: false });

        // Act
        const wrapper = mount(Tooltip, {
            props: { text: 'More info' },
            slots: { default: '<button type="button">Trigger</button>' },
        });

        // Assert
        expect(wrapper.findComponent(PopoverRoot).exists()).toBe(true);
        expect(wrapper.findComponent(TooltipRoot).exists()).toBe(false);
        expect(wrapper.findComponent(TooltipProvider).exists()).toBe(false);
    });

    it('renders when only a content slot is provided', () => {
        // Act
        const wrapper = mount(Tooltip, {
            slots: {
                default: '<button type="button">Trigger</button>',
                content: '<span>Rich content</span>',
            },
        });

        // Assert
        expect(wrapper.findComponent(TooltipRoot).exists()).toBe(true);
    });
});
