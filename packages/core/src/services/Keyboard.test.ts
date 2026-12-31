import { useKeyboardShortcut } from '@aerogel/core/composables/useKeyboardShortcut';
import { createModal, showModal } from '@aerogel/core/ui/modals';
import { beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';
import { createApp, defineComponent, h } from 'vue';

import Keyboard from './Keyboard';

describe('Keyboard', () => {
    beforeAll(() => Keyboard.launch());
    beforeEach(() => void (Keyboard.singleKeyShortcuts = true));

    it('triggers shortcuts', () => {
        // Arrange
        const listener = vi.fn();
        const off = Keyboard.on('s', listener);

        // Act
        const handled = press('s');
        const unrelated = press('a');

        off();
        press('s');

        // Assert
        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenCalledWith(handled);
        expect(handled.defaultPrevented).toBe(true);
        expect(unrelated.defaultPrevented).toBe(false);
    });

    it('matches modifiers', () => {
        // Arrange
        const search = vi.fn();
        const palette = vi.fn();
        const help = vi.fn();
        const next = vi.fn();
        const previous = vi.fn();

        onTestFinished(Keyboard.on('s', search));
        onTestFinished(Keyboard.on('Shift+Ctrl+K', palette));
        onTestFinished(Keyboard.on('?', help));
        onTestFinished(Keyboard.on(' ', next));
        onTestFinished(Keyboard.on('Shift+ ', previous));

        // Act
        const save = press('s', { ctrlKey: true });

        press('k');
        press('k', { ctrlKey: true });
        press('K', { ctrlKey: true, shiftKey: true });
        press('?', { shiftKey: true });
        press(' ');
        press(' ', { shiftKey: true });

        // Assert
        expect(search).not.toHaveBeenCalled();
        expect(save.defaultPrevented).toBe(false);
        expect(palette).toHaveBeenCalledTimes(1);
        expect(help).toHaveBeenCalledTimes(1);
        expect(next).toHaveBeenCalledTimes(1);
        expect(previous).toHaveBeenCalledTimes(1);
    });

    it('ignores keys handled by the focused element', () => {
        // Arrange
        const search = vi.fn();
        const palette = vi.fn();
        const input = render('<input type="text" />');
        const editable = render('<div contenteditable="true"></div>');
        const nonEditable = render('<div contenteditable="false"></div>');
        const menuItem = render('<div role="menu"><button role="menuitem">Settings</button></div>')
            .firstElementChild as Element;
        const button = render('<button>Save</button>');

        onTestFinished(Keyboard.on('s', search));
        onTestFinished(Keyboard.on('ctrl+k', palette));

        // Act - Input targets
        const typed = press('s', { target: input });

        press('s', { target: editable });
        press('s', { target: menuItem });
        press('k', { target: input, ctrlKey: true });

        // Assert - Input targets
        expect(search).not.toHaveBeenCalled();
        expect(typed.defaultPrevented).toBe(false);
        expect(palette).toHaveBeenCalledTimes(1);

        // Act - Non-input targets
        press('s', { target: button });
        press('s', { target: nonEditable });

        // Assert - Non-input targets
        expect(search).toHaveBeenCalledTimes(2);
    });

    it('ignores single-key shortcuts when they are disabled', () => {
        // Arrange
        const search = vi.fn();
        const palette = vi.fn();

        onTestFinished(Keyboard.on('s', search));
        onTestFinished(Keyboard.on('ctrl+k', palette));

        // Act
        Keyboard.singleKeyShortcuts = false;

        const event = press('s');

        press('k', { ctrlKey: true });

        // Assert
        expect(search).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
        expect(palette).toHaveBeenCalledTimes(1);
    });

    it('ignores shortcuts behind modals', () => {
        // Arrange
        const listener = vi.fn();
        const modal = createModal(defineComponent({ render: () => h('div') }));

        onTestFinished(Keyboard.on('s', listener));
        onTestFinished(() => modal.remove());

        // Closed modals stay in the list while their closing animation runs.
        modal.removeOnClose.value = false;
        modal.visible.value = true;
        void showModal(modal);

        // Act
        const event = press('s');

        void modal.close();
        press('s');

        // Assert
        expect(event.defaultPrevented).toBe(false);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('removes component shortcuts when unmounted', () => {
        // Arrange
        const listener = vi.fn();
        const app = createApp({
            setup() {
                useKeyboardShortcut('s', listener);

                return () => h('div');
            },
        });

        app.mount(document.createElement('div'));

        // Act
        press('s');
        app.unmount();
        press('s');

        // Assert
        expect(listener).toHaveBeenCalledTimes(1);
    });

    function press(key: string, options: KeyboardEventInit & { target?: Element } = {}): KeyboardEvent {
        const { target, ...init } = options;
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });

        (target ?? document.body).dispatchEvent(event);

        return event;
    }

    function render(html: string): Element {
        const wrapper = document.createElement('div');

        wrapper.innerHTML = html;
        document.body.append(wrapper);
        onTestFinished(() => wrapper.remove());

        return wrapper.firstElementChild as Element;
    }
});
