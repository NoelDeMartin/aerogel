import { describe, expect, it } from 'vite-plus/test';
import { ref } from 'vue';

import { useSelection } from './useSelection';

describe('useSelection', () => {
    interface Item {
        id: string | null;
    }

    const a = { id: 'a' };
    const b = { id: 'b' };
    const c = { id: 'c' };
    const d = { id: 'd' };

    it('only exposes selected items that are included in the items', () => {
        // Arrange
        const items = ref<Item[]>([a, b, c]);
        const selection = useSelection(items, { key: 'id' });

        selection.toggle(a, true);
        selection.toggle(b, true);

        // Act
        items.value = [a, c];

        // Assert - Only visible items
        expect(selection.keys.value).toEqual(['a']);
        expect(selection.items.value).toEqual([a]);

        // Act - Restore
        items.value = [a, b, c];

        // Assert - Restore
        expect(selection.keys.value).toEqual(['a', 'b']);
    });

    it('clears hidden items', () => {
        // Arrange
        const items = ref<Item[]>([a, b]);
        const selection = useSelection(items, { key: 'id' });

        selection.toggleMany([a, b], true);
        items.value = [a];

        // Act
        selection.clear();
        items.value = [a, b];

        // Assert
        expect(selection.keys.value).toEqual([]);
    });

    it('replaces hidden items when selecting all', () => {
        // Arrange
        const items = ref<Item[]>([a, b, c]);
        const selection = useSelection(items, { key: 'id' });

        selection.toggle(b, true);
        items.value = [a, c];

        // Act
        selection.selectAll();
        items.value = [a, b, c];

        // Assert
        expect(selection.keys.value).toEqual(['a', 'c']);
    });

    it('selects ranges', () => {
        // Arrange
        const items = ref<Item[]>([a, b, c, d]);
        const selection = useSelection(items, { key: 'id' });

        // Act
        selection.toggle(b, true);
        selection.toggle(d, true, { range: true });

        // Assert
        expect(selection.keys.value).toEqual(['b', 'c', 'd']);
    });

    it('selects ranges in a custom order', () => {
        // Arrange
        const items = ref<Item[]>([a, b, c, d]);
        const selection = useSelection(items, { key: 'id' });

        // Act
        selection.toggle(d, true);
        selection.toggle(c, true, { range: true, order: [d, a, b, c] });

        // Assert
        expect(selection.keys.value).toEqual(['a', 'b', 'c', 'd']);
    });

    it('resets the range anchor when replacing selection', () => {
        // Arrange
        const items = ref<Item[]>([a, b, c, d]);
        const selection = useSelection(items, { key: 'id' });

        selection.toggle(a, true);

        // Act
        selection.replace([]);
        selection.toggle(d, true, { range: true });

        // Assert
        expect(selection.keys.value).toEqual(['d']);
    });

    it('resets the range anchor when toggling many items', () => {
        // Arrange
        const items = ref<Item[]>([a, b, c, d]);
        const selection = useSelection(items, { key: 'id' });

        selection.toggle(a, true);

        // Act
        selection.toggleMany([a, b], false);
        selection.toggle(d, true, { range: true });

        // Assert
        expect(selection.keys.value).toEqual(['d']);
    });

    it('does not select items without key', () => {
        // Arrange
        const unkeyed = { id: null };
        const items = ref<Item[]>([a, unkeyed]);
        const selection = useSelection(items, { key: 'id' });

        // Act
        selection.toggleMany(items.value, true);

        // Assert
        expect(selection.isSelectable(unkeyed)).toBe(false);
        expect(selection.keys.value).toEqual(['a']);
        expect(() => selection.toggle(unkeyed, true)).toThrow();
    });

    it('fails selecting items without a key', () => {
        // Arrange
        const items = ref<Item[]>([a, b]);
        const selection = useSelection(items, { key: undefined });

        // Act & Assert
        expect(selection.keys.value).toEqual([]);
        expect(() => selection.toggle(a, true)).toThrow();
    });
});
