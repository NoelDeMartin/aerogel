import Service from '@aerogel/core/services/Service';
import { modals } from '@aerogel/core/ui/modals';
import { arrayRemove, facade } from '@noeldemartin/utils';

const KEYBOARD_MODIFIERS = ['ctrl', 'alt', 'shift', 'meta'] as const;
const KEYBOARD_INPUT_SELECTOR =
    'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="combobox"], [role="listbox"], [role="menu"]';

type KeyboardModifier = (typeof KEYBOARD_MODIFIERS)[number];

export type KeyboardShortcutListener = (event: KeyboardEvent) => unknown;

export class KeyboardService extends Service {
    private listeners: Record<string, KeyboardShortcutListener[]> = {};

    public on(shortcut: string, listener: KeyboardShortcutListener): () => void {
        const listeners = (this.listeners[this.normalizeShortcut(shortcut)] ??= []);

        listeners.push(listener);

        return () => void arrayRemove(listeners, listener);
    }

    protected override async boot(): Promise<void> {
        globalThis.document?.addEventListener('keydown', (event) => this.onKeyDown(event));
    }

    private onKeyDown(event: KeyboardEvent): void {
        // Some browsers dispatch keydown events without a key when autofilling forms.
        if (!event.key || event.defaultPrevented || event.repeat || modals.value.some((modal) => modal.visible.value)) {
            return;
        }

        if (this.isInputTarget(event.target) && !event.ctrlKey && !event.metaKey) {
            return;
        }

        const listeners = this.listeners[this.getEventShortcut(event)];

        if (!listeners?.length) {
            return;
        }

        event.preventDefault();
        [...listeners].forEach((listener) => listener(event));
    }

    private formatShortcut(key: string, hasModifier: (modifier: KeyboardModifier) => boolean): string {
        // Keyboard layouts differ in which symbols need shift, so it only counts for letters, space, and named keys.
        const ignoreShift = key.length === 1 && key !== ' ' && key.toUpperCase() === key.toLowerCase();
        const modifiers = KEYBOARD_MODIFIERS.filter(
            (modifier) => hasModifier(modifier) && !(ignoreShift && modifier === 'shift'),
        );

        return [...modifiers, key].join('+');
    }

    private normalizeShortcut(shortcut: string): string {
        const keys = shortcut.toLowerCase().split('+');
        const key = keys.pop() || '+';

        return this.formatShortcut(key, (modifier) => keys.includes(modifier));
    }

    private getEventShortcut(event: KeyboardEvent): string {
        return this.formatShortcut(event.key.toLowerCase(), (modifier) => event[`${modifier}Key`]);
    }

    private isInputTarget(target: EventTarget | null): boolean {
        return target instanceof Element && !!target.closest(KEYBOARD_INPUT_SELECTOR);
    }
}

export default facade(KeyboardService);
