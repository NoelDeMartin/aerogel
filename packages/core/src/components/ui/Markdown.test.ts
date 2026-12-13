import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vite-plus/test';
import { defineComponent, h, nextTick, ref } from 'vue';

import Markdown from './Markdown.vue';

describe('Markdown', () => {
    it('renders named slot for block-level placeholder without wrapping paragraph', () => {
        // Arrange
        const text = [
            'Media Kraken is developed by [Noel](https://noeldemartin.com/).',
            '',
            '[[tmdb]]',
            '',
            '*Attribution notice.*',
        ].join('\n');

        // Act
        const wrapper = mount(Markdown, {
            props: { text },
            slots: {
                tmdb: () => h('div', { class: 'tmdb-badge' }, 'TMDb Logo'),
            },
        });

        // Assert
        expect(wrapper.find('.tmdb-badge').exists()).toBe(true);
        expect(wrapper.find('.tmdb-badge').text()).toBe('TMDb Logo');
        expect(wrapper.find('p .tmdb-badge').exists()).toBe(false);
        expect(wrapper.findAll('p')).toHaveLength(2);
        expect(wrapper.find('a').attributes('href')).toBe('https://noeldemartin.com/');
        expect(wrapper.find('em').text()).toBe('Attribution notice.');
    });

    it('renders named slots inline with live Vue components and reactivity', async () => {
        // Arrange
        const count = ref(1);
        const onClick = vi.fn(() => {
            count.value += 1;
        });
        const CounterButton = defineComponent({
            setup() {
                return () => h('button', { type: 'button', onClick }, `Count: ${count.value}`);
            },
        });

        // Act - Initial render
        const wrapper = mount(Markdown, {
            props: { text: 'Created by **[[author]]** ([[counter]]).' },
            slots: {
                author: () => h('a', { href: '/alice' }, 'Alice'),
                counter: () => h(CounterButton),
            },
        });

        // Assert - Initial render
        expect(wrapper.find('strong a').attributes('href')).toBe('/alice');
        expect(wrapper.find('strong a').text()).toBe('Alice');
        expect(wrapper.find('button').text()).toBe('Count: 1');

        // Act - Click
        await wrapper.find('button').trigger('click');
        await nextTick();

        // Assert - Click
        expect(onClick).toHaveBeenCalledOnce();
        expect(wrapper.find('button').text()).toBe('Count: 2');
    });

    it('renders named slots in inline mode', () => {
        // Act
        const wrapper = mount(Markdown, {
            props: {
                text: 'Created by [[name]]',
                inline: true,
            },
            slots: {
                name: () => h('a', { href: '/bob' }, 'Bob'),
            },
        });

        // Assert
        expect(wrapper.element.tagName).toBe('SPAN');
        expect(wrapper.find('a').text()).toBe('Bob');
        expect(wrapper.text()).toBe('Created by Bob');
    });

    it('renders repeated placeholders and preserves unmatched placeholders', () => {
        // Act
        const wrapper = mount(Markdown, {
            props: {
                text: '[[star]] Hello [[unknown]] [[constructor]] [[toString]] [[star]]',
            },
            slots: {
                star: () => h('span', { class: 'star' }, '★'),
            },
        });

        // Assert
        expect(wrapper.findAll('.star')).toHaveLength(2);
        expect(wrapper.text()).toBe('★ Hello [[unknown]] [[constructor]] [[toString]] ★');
    });

    it('does not replace placeholders inside code blocks', () => {
        // Act
        const wrapper = mount(Markdown, {
            props: {
                text: ['Use `[[tmdb]]` to render [[tmdb]].', '', '```', '[[tmdb]]', '```'].join('\n'),
            },
            slots: {
                tmdb: () => h('span', { class: 'slot-value' }, 'TMDb'),
            },
        });

        // Assert
        expect(wrapper.find('p code').text()).toBe('[[tmdb]]');
        expect(wrapper.find('pre code').text().trim()).toBe('[[tmdb]]');
        expect(wrapper.findAll('.slot-value')).toHaveLength(1);
        expect(wrapper.find('.slot-value').text()).toBe('TMDb');
    });

    it('keeps action links working alongside named slots', async () => {
        // Arrange
        const doSomething = vi.fn();
        const wrapper = mount(Markdown, {
            props: {
                text: '[[badge]] Click [here](#action:do-something).',
                actions: { 'do-something': doSomething },
            },
            slots: {
                badge: () => h('span', { class: 'badge' }, 'NEW'),
            },
        });

        // Act
        await wrapper.find('button[data-markdown-action="do-something"]').trigger('click');

        // Assert
        expect(wrapper.find('.badge').text()).toBe('NEW');
        expect(doSomething).toHaveBeenCalledOnce();
    });

    it('wraps content in TruncatedContent and forwards truncation props when truncate is set', () => {
        // Act
        const wrapper = mount(Markdown, {
            props: {
                text: 'Some **markdown** description.',
                truncate: true,
                truncatedMaxLines: 5,
                truncatedShowMoreLabel: 'Read more',
                truncatedShowLessLabel: 'Read less',
                truncatedTogglePosition: 'end',
            },
            attrs: {
                class: 'max-w-none',
            },
        });

        // Assert
        const truncated = wrapper.findComponent({ name: 'TruncatedContent' });

        expect(truncated.exists()).toBe(true);
        expect(truncated.props('maxLines')).toBe(5);
        expect(truncated.props('showMoreLabel')).toBe('Read more');
        expect(truncated.props('showLessLabel')).toBe('Read less');
        expect(truncated.props('togglePosition')).toBe('end');
        expect((wrapper.find('.overflow-hidden').element as HTMLElement).style.maxHeight).toBe('5lh');
        expect(wrapper.find('.prose.max-w-none').exists()).toBe(true);
        expect(wrapper.find('strong').text()).toBe('markdown');
    });

    it('skips truncation when both truncate and inline are set', () => {
        // Act
        const wrapper = mount(Markdown, {
            props: {
                text: 'Inline **markdown** text.',
                truncate: true,
                inline: true,
            },
        });

        // Assert
        expect(wrapper.findComponent({ name: 'TruncatedContent' }).exists()).toBe(false);
        expect(wrapper.element.tagName).toBe('SPAN');
        expect(wrapper.find('strong').text()).toBe('markdown');
    });
});
