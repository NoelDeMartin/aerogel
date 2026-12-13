import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vite-plus/test';
import { nextTick } from 'vue';

import TruncatedContent from './TruncatedContent.vue';

describe('TruncatedContent', () => {
    it('defaults to 4lh max-height and hides toggle when content does not overflow', async () => {
        // Act
        const wrapper = mount(TruncatedContent, {
            slots: { default: '<p>Short description</p>' },
        });

        await nextTick();

        // Assert
        expect((wrapper.find('.overflow-hidden').element as HTMLElement).style.maxHeight).toBe('4lh');
        expect(wrapper.find('button').exists()).toBe(false);
    });

    it('shows the toggle button when content overflows and toggles expanded state', async () => {
        // Arrange
        const resizeObserver = stubResizeObserver();

        const wrapper = mount(TruncatedContent, {
            props: {
                maxLines: 3,
                showMoreLabel: 'Read more',
                showLessLabel: 'Read less',
            },
            slots: { default: '<p>Very long content</p>' },
        });

        const container = wrapper.find('.overflow-hidden').element as HTMLElement;
        const inner = container.firstElementChild as HTMLElement;

        stubDimensions(container, { clientHeight: 72, scrollHeight: 300 });
        stubDimensions(inner, { clientHeight: 300, scrollHeight: 300 });

        resizeObserver.trigger();
        await nextTick();

        // Assert - Collapsed
        const button = wrapper.find('button');

        expect(button.exists()).toBe(true);
        expect(button.text()).toContain('Read more');
        expect(button.attributes('aria-expanded')).toBe('false');
        expect(container.style.maxHeight).toBe('3lh');

        // Act - Expand
        await button.trigger('click');

        // Assert - Expanded
        expect(button.text()).toContain('Read less');
        expect(button.attributes('aria-expanded')).toBe('true');
        expect(container.style.maxHeight).toBe('');

        // Act - Collapse
        await button.trigger('click');

        // Assert - Collapsed again
        expect(button.text()).toContain('Read more');
        expect(button.attributes('aria-expanded')).toBe('false');
    });

    it('auto-expands when the collapsed container is scrolled by Find-in-Page', async () => {
        // Arrange
        const resizeObserver = stubResizeObserver();

        const wrapper = mount(TruncatedContent, {
            slots: { default: '<p>Searchable hidden content</p>' },
        });

        const container = wrapper.find('.overflow-hidden').element as HTMLElement;
        const inner = container.firstElementChild as HTMLElement;

        stubDimensions(container, { clientHeight: 96, scrollHeight: 400 });
        stubDimensions(inner, { clientHeight: 400, scrollHeight: 400 });

        resizeObserver.trigger();
        await nextTick();

        // Act - Browser scrolls the overflow-hidden container
        container.scrollTop = 180;
        await wrapper.find('.overflow-hidden').trigger('scroll');

        // Assert
        expect(wrapper.find('button').attributes('aria-expanded')).toBe('true');
        expect(container.scrollTop).toBe(0);
    });

    it('applies maxHeight (number/string) and collapsedClass precedence over maxLines', () => {
        // Act - Number maxHeight
        const numericWrapper = mount(TruncatedContent, {
            props: { maxHeight: 150, collapsedClass: 'max-h-40', maxLines: 2 },
            slots: { default: '<p>Content</p>' },
        });
        const numericContainer = numericWrapper.find('.overflow-hidden');

        // Assert - Number maxHeight
        expect((numericContainer.element as HTMLElement).style.maxHeight).toBe('150px');
        expect(numericContainer.classes()).not.toContain('max-h-40');

        // Act - String maxHeight
        const stringWrapper = mount(TruncatedContent, {
            props: { maxHeight: '10rem', collapsedClass: 'max-h-40', maxLines: 2 },
            slots: { default: '<p>Content</p>' },
        });
        const stringContainer = stringWrapper.find('.overflow-hidden');

        // Assert - String maxHeight
        expect((stringContainer.element as HTMLElement).style.maxHeight).toBe('10rem');
        expect(stringContainer.classes()).not.toContain('max-h-40');

        // Act - collapsedClass without maxHeight
        const classWrapper = mount(TruncatedContent, {
            props: { collapsedClass: 'max-h-40', maxLines: 2 },
            slots: { default: '<p>Content</p>' },
        });
        const classContainer = classWrapper.find('.overflow-hidden');

        // Assert - collapsedClass without maxHeight
        expect((classContainer.element as HTMLElement).style.maxHeight).toBe('');
        expect(classContainer.classes()).toContain('max-h-40');
    });

    it('renders toggle when initially mounted with expanded = true and allows collapsing', async () => {
        // Arrange
        const wrapper = mount(TruncatedContent, {
            props: {
                expanded: true,
                showMoreLabel: 'Show more',
                showLessLabel: 'Show less',
            },
            slots: { default: '<p>Initially expanded content</p>' },
        });

        await nextTick();

        // Assert - Initially expanded with "Show less" button
        const button = wrapper.find('button');

        expect(button.exists()).toBe(true);
        expect(button.text()).toContain('Show less');
        expect(button.attributes('aria-expanded')).toBe('true');

        // Arrange - Collapse
        const container = wrapper.find('.overflow-hidden').element as HTMLElement;

        stubDimensions(container, { clientHeight: 96, scrollHeight: 300 });

        // Act - Collapse
        await button.trigger('click');
        await nextTick();

        // Assert - Collapsed with "Show more" button
        expect(wrapper.find('button').text()).toContain('Show more');
        expect(wrapper.find('button').attributes('aria-expanded')).toBe('false');
    });

    it('auto-expands on selectionchange when selection lands in clipped content', async () => {
        // Arrange
        const resizeObserver = stubResizeObserver();
        const wrapper = mount(TruncatedContent, {
            slots: { default: '<p>Searchable hidden content</p>' },
        });

        const container = wrapper.find('.overflow-hidden').element as HTMLElement;
        const inner = container.firstElementChild as HTMLElement;
        const textNode = wrapper.find('p').element.firstChild as Node;

        stubDimensions(container, { clientHeight: 96, scrollHeight: 400 });
        stubDimensions(inner, { clientHeight: 400, scrollHeight: 400 });
        vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
            top: 0,
            bottom: 96,
            left: 0,
            right: 400,
            width: 400,
            height: 96,
            x: 0,
            y: 0,
            toJSON: () => {},
        });

        resizeObserver.trigger();
        await nextTick();

        // Act - Selection in visible top area stays collapsed
        let rangeBottom = 20;

        vi.spyOn(window, 'getSelection').mockReturnValue({
            rangeCount: 1,
            isCollapsed: false,
            getRangeAt: () =>
                ({
                    commonAncestorContainer: textNode,
                    getBoundingClientRect: () => ({
                        top: rangeBottom - 16,
                        bottom: rangeBottom,
                        left: 0,
                        right: 100,
                        width: 100,
                        height: 16,
                        x: 0,
                        y: rangeBottom - 16,
                        toJSON: () => {},
                    }),
                }) as unknown as Range,
        } as unknown as Selection);

        document.dispatchEvent(new Event('selectionchange'));
        await nextTick();

        // Assert - Still collapsed
        expect(wrapper.find('button').attributes('aria-expanded')).toBe('false');

        // Act - Selection in clipped area triggers auto-expand
        rangeBottom = 250;
        document.dispatchEvent(new Event('selectionchange'));
        await nextTick();

        // Assert - Expanded
        expect(wrapper.find('button').attributes('aria-expanded')).toBe('true');
    });

    function stubDimensions(el: HTMLElement, dimensions: { clientHeight: number; scrollHeight: number }) {
        Object.defineProperty(el, 'clientHeight', { configurable: true, value: dimensions.clientHeight });
        Object.defineProperty(el, 'scrollHeight', { configurable: true, value: dimensions.scrollHeight });
    }

    function stubResizeObserver() {
        let callback: ResizeObserverCallback | null = null;

        vi.stubGlobal(
            'ResizeObserver',
            class {
                constructor(cb: ResizeObserverCallback) {
                    callback = cb;
                }
                observe() {}
                disconnect() {}
            },
        );

        return {
            trigger() {
                callback?.([], {} as ResizeObserver);
            },
        };
    }
});
