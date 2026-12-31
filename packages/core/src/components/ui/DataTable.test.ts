import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vite-plus/test';
import { defineComponent, nextTick, ref } from 'vue';

import DataTable from './DataTable.vue';
import DataTableColumn from './DataTableColumn.vue';

describe('DataTable', () => {
    interface Item {
        id: string | null;
        name: string;
    }

    const a: Item = { id: 'a', name: 'Alpha' };
    const b: Item = { id: 'b', name: 'Beta' };
    const c: Item = { id: 'c', name: 'Gamma' };
    const d: Item = { id: 'd', name: 'Delta' };

    it('preserves hidden selections when v-model:selected is bound to a ref', async () => {
        // Arrange
        const { items, selected, getRowCheckboxes } = mountSelectableTable([a, b, c]);

        // Act - Select rows a and b
        await getRowCheckboxes()[0]?.setValue(true);
        await getRowCheckboxes()[1]?.setValue(true);
        await nextTick();

        // Assert - Initial selection
        expect(selected.value).toEqual(['a', 'b']);

        // Act - Filter out b
        items.value = [a, c];
        await nextTick();

        // Assert - Only visible selection is exposed
        expect(selected.value).toEqual(['a']);

        // Act - Restore b
        items.value = [a, b, c];
        await nextTick();

        // Assert - Hidden selection is restored
        expect(selected.value).toEqual(['a', 'b']);
        expect(getRowCheckboxes()[1]?.element.checked).toBe(true);
    });

    it('clears hidden selections and range anchor when parent clears v-model:selected', async () => {
        // Arrange
        const { items, selected, getRowCheckboxes } = mountSelectableTable([a, b, c, d]);

        await getRowCheckboxes()[0]?.setValue(true);
        await getRowCheckboxes()[1]?.setValue(true);
        await nextTick();

        items.value = [a, c, d];
        await nextTick();

        // Act - Parent clears selection
        selected.value = [];
        await nextTick();

        items.value = [a, b, c, d];
        await nextTick();

        // Assert - Selection is cleared
        expect(selected.value).toEqual([]);

        // Act - Shift+click last row (should not range-select from stale anchor)
        await shiftClick(getRowCheckboxes()[3]!);
        await nextTick();

        // Assert
        expect(selected.value).toEqual(['d']);
    });

    it('resets range selection after toggling so keyboard toggles do not select a range', async () => {
        // Arrange
        const { selected, getRowCheckboxes } = mountSelectableTable([a, b, c, d]);

        // Act - Select a, then Shift+click c to trigger range selection
        await getRowCheckboxes()[0]?.setValue(true);
        await shiftClick(getRowCheckboxes()[2]!);
        await nextTick();

        // Assert - Range selection
        expect(selected.value).toEqual(['a', 'b', 'c']);

        // Act - Toggle a off, then toggle d without a click event (e.g. pressing Space on the checkbox)
        await getRowCheckboxes()[0]?.setValue(false);
        await getRowCheckboxes()[3]?.setValue(true);
        await nextTick();

        // Assert - Only d is added (range selection did not persist after Shift+click)
        expect(selected.value).toEqual(['b', 'c', 'd']);
    });

    it('ignores Shift+clicks outside the checkbox so they do not trigger a later range selection', async () => {
        // Arrange
        const { wrapper, selected, getRowCheckboxes } = mountSelectableTable([a, b, c, d]);

        await getRowCheckboxes()[0]?.setValue(true);
        await nextTick();

        // Act - Shift+click the <td> padding of row b, missing the checkbox
        await wrapper.findAll('tbody tr')[1]?.find('td').trigger('click', { shiftKey: true });

        // Act - Toggle d via keyboard (no click event)
        await getRowCheckboxes()[3]?.setValue(true);
        await nextTick();

        // Assert - Only a and d are selected, not b or c
        expect(selected.value).toEqual(['a', 'd']);
    });

    it('updates and toggles the header select-page checkbox across pages and unselectable items', async () => {
        // Arrange
        const unselectable: Item = { id: null, name: 'Unselectable' };
        const { page, selected, getHeaderCheckbox, getRowCheckboxes } = mountSelectableTable(
            [a, b, unselectable, c, d],
            { itemsPerPage: 3 },
        );

        // Assert - Initial state: none selected on page 1 (a, b, unselectable)
        expect(getHeaderCheckbox().element.checked).toBe(false);
        expect(getHeaderCheckbox().element.indeterminate).toBe(false);
        expect(getRowCheckboxes()).toHaveLength(2);

        // Act - Select one item on page 1 -> indeterminate
        await getRowCheckboxes()[0]?.setValue(true);
        await nextTick();

        // Assert - Indeterminate state
        expect(getHeaderCheckbox().element.checked).toBe(false);
        expect(getHeaderCheckbox().element.indeterminate).toBe(true);

        // Act - Toggle header checkbox -> selects all selectable items on page 1 only
        await getHeaderCheckbox().setValue(true);
        await nextTick();

        // Assert - All selectable items on page 1 selected
        expect(selected.value).toEqual(['a', 'b']);
        expect(getHeaderCheckbox().element.checked).toBe(true);
        expect(getHeaderCheckbox().element.indeterminate).toBe(false);

        // Act - Go to page 2 (c, d) -> header checkbox reflects page 2 (none)
        page.value = 2;
        await nextTick();

        // Assert - Page 2 starts unselected
        expect(getHeaderCheckbox().element.checked).toBe(false);
        expect(getHeaderCheckbox().element.indeterminate).toBe(false);

        // Act - Toggle header checkbox on page 2 -> selects c and d while keeping page 1 selected
        await getHeaderCheckbox().setValue(true);
        await nextTick();

        // Assert - Both pages selected
        expect(selected.value).toEqual(['a', 'b', 'c', 'd']);
        expect(getHeaderCheckbox().element.checked).toBe(true);

        // Act - Uncheck header checkbox on page 2 -> deselects only page 2
        await getHeaderCheckbox().setValue(false);
        await nextTick();

        // Assert - Only page 1 remains selected
        expect(selected.value).toEqual(['a', 'b']);
        expect(getHeaderCheckbox().element.checked).toBe(false);
        expect(getHeaderCheckbox().element.indeterminate).toBe(false);
    });

    it('disables the header select-page checkbox when no items on the page are selectable', () => {
        // Arrange
        const { getHeaderCheckbox } = mountSelectableTable([{ id: null, name: 'Unselectable' }]);

        // Assert
        expect(getHeaderCheckbox().element.disabled).toBe(true);
    });

    it('names row checkboxes and sort buttons after their content', () => {
        // Arrange
        const Host = defineComponent({
            components: { DataTable, DataTableColumn },
            setup: () => ({ items: [a, b] }),
            template: `
                <DataTable :items="items" item-key="id" selectable>
                    <DataTableColumn field="name" header="Name" sortable />
                </DataTable>
            `,
        });

        // Act
        const wrapper = mount(Host);

        // Assert
        expect(wrapper.findAll('tbody label').map((label) => label.text())).toEqual(['Select Alpha', 'Select Beta']);
        expect(wrapper.find('thead button').text()).toEqual('Name');
    });

    it('uses a generic row checkbox label when the first field is not text', () => {
        // Arrange
        const Host = defineComponent({
            components: { DataTable, DataTableColumn },
            setup: () => ({ items: [{ id: 'a', author: { name: 'Alice' } }] }),
            template: `
                <DataTable :items="items" item-key="id" selectable>
                    <DataTableColumn v-slot="{ item }" field="author" header="Author">{{ item.author.name }}</DataTableColumn>
                </DataTable>
            `,
        });

        // Act
        const wrapper = mount(Host);

        // Assert
        expect(wrapper.find('tbody label').text()).toEqual('Select row');
    });

    it('throws a clear error when selectable is enabled without item-key', () => {
        // Arrange
        const Host = defineComponent({
            components: { DataTable, DataTableColumn },
            setup() {
                return { items: [a] };
            },
            template: `
                <DataTable :items="items" selectable>
                    <DataTableColumn field="name" header="Name" />
                </DataTable>
            `,
        });

        // Act & Assert
        expect(() => mount(Host)).toThrow('<DataTable> requires the "item-key" prop when "selectable" is enabled');
    });

    async function shiftClick(
        checkbox: ReturnType<ReturnType<typeof mountSelectableTable>['getRowCheckboxes']>[number],
    ) {
        await checkbox.trigger('click', { shiftKey: true });
        await checkbox.trigger('input');
    }

    function mountSelectableTable(initialItems: Item[], options: { itemsPerPage?: number } = {}) {
        const items = ref<Item[]>(initialItems);
        const page = ref(1);
        const selected = ref<string[]>([]);

        const Host = defineComponent({
            components: { DataTable, DataTableColumn },
            setup() {
                return { items, page, selected, itemsPerPage: options.itemsPerPage };
            },
            template: `
                <DataTable
                    v-model:page="page"
                    v-model:selected="selected"
                    :items="items"
                    :items-per-page="itemsPerPage"
                    item-key="id"
                    selectable
                >
                    <DataTableColumn field="name" header="Name" />
                </DataTable>
            `,
        });

        const wrapper = mount(Host);

        return {
            wrapper,
            items,
            page,
            selected,
            getHeaderCheckbox: () => wrapper.find<HTMLInputElement>('thead input[type="checkbox"]'),
            getRowCheckboxes: () => wrapper.findAll<HTMLInputElement>('tbody input[type="checkbox"]'),
        };
    }
});
