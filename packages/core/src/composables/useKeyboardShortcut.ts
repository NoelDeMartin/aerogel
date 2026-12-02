import Keyboard from '@aerogel/core/services/Keyboard';
import type { KeyboardShortcutListener } from '@aerogel/core/services/Keyboard';
import { onUnmounted } from 'vue';

export function useKeyboardShortcut(shortcut: string, listener: KeyboardShortcutListener): void {
    const unsubscribe = Keyboard.on(shortcut, listener);

    onUnmounted(() => unsubscribe());
}
