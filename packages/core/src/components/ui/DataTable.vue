<template>
    <div class="flex flex-col gap-2">
        <template v-if="items.length > 0">
            <div class="relative overflow-x-auto">
                <table
                    :id
                    class="w-full border-collapse border border-(--border-color) [--border-color:var(--color-slate-300)] dark:[--border-color:var(--color-slate-700)]"
                >
                    <thead>
                        <tr>
                            <th v-if="selectable" class="w-px border border-(--border-color) px-4 py-2.5">
                                <Checkbox
                                    :model-value="pageSelection === 'all'"
                                    :indeterminate="pageSelection === 'some'"
                                    :disabled="selectablePageItems.length === 0"
                                    :label="translateWithDefault('pagination.selectPage', 'Select all in this page')"
                                    label-class="sr-only"
                                    :aria-controls="id"
                                    @update:model-value="selection.toggleMany(selectablePageItems, !!$event)"
                                />
                            </th>
                            <th
                                v-for="(column, columnIndex) of columns"
                                :key="columnIndex"
                                class="border border-(--border-color)"
                                :class="{ 'px-4 py-2.5': !column.sortable }"
                                :aria-sort="
                                    column.sortable && column.field
                                        ? sortingColumns[column.field]
                                            ? ARIA_SORT[sortingColumns[column.field] as ArraySortDirection]
                                            : 'none'
                                        : undefined
                                "
                            >
                                <Button
                                    v-if="column.sortable"
                                    variant="ghost"
                                    class="w-full justify-start rounded-none px-4 py-2.5"
                                    :title="
                                        !(column.field && column.field in sortingColumns)
                                            ? translateWithDefault('pagination.sortAscending', 'Sort ascending')
                                            : sortingColumns[column.field] === 'asc'
                                              ? translateWithDefault('pagination.sortDescending', 'Sort descending')
                                              : translateWithDefault('pagination.unsort', 'Reset sort')
                                    "
                                    @click="toggleSort(column.field, $event)"
                                >
                                    <template v-if="!(column.field && column.field in sortingColumns)">
                                        <IconListBold class="size-4" />
                                        <span class="sr-only">
                                            {{ translateWithDefault('pagination.sortAscending', 'Sort ascending') }}
                                        </span>
                                    </template>
                                    <template v-else-if="column.field && sortingColumns[column.field] === 'asc'">
                                        <IconSortSmallestFirst class="size-4" />
                                        <span class="sr-only">
                                            {{ translateWithDefault('pagination.sortDescending', 'Sort descending') }}
                                        </span>
                                    </template>
                                    <template v-else>
                                        <IconSortLargestFirst class="size-4" />
                                        <span class="sr-only">
                                            {{ translateWithDefault('pagination.unsort', 'Reset sort') }}
                                        </span>
                                    </template>
                                    <span :class="classes('text-base font-semibold', column.headerClass)">
                                        {{ column.header }}
                                    </span>
                                </Button>
                                <span v-else :class="classes('text-base font-semibold', column.headerClass)">
                                    {{ column.header }}
                                </span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="(item, rowIndex) of filteredItems"
                            :key="getItemKey(item, rowIndex)"
                            :class="{
                                'bg-primary-50 dark:bg-primary-950/40': selectable && selection.isSelected(item),
                            }"
                        >
                            <td v-if="selectable" class="border border-(--border-color) px-4 py-2.5">
                                <Checkbox
                                    v-if="selection.isSelectable(item)"
                                    :model-value="selection.isSelected(item)"
                                    :label="translateWithDefault('pagination.selectRow', 'Select row')"
                                    label-class="sr-only"
                                    @click.capture="setRangeSelection($event.shiftKey)"
                                    @update:model-value="toggleSelection(item, !!$event)"
                                />
                            </td>
                            <td
                                v-for="(column, columnIndex) of columns"
                                :key="columnIndex"
                                :class="classes('border border-(--border-color) px-4 py-2.5', column.class)"
                            >
                                <CellContent :content="column.content" :item />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <div v-if="pagination" class="flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
                <span class="text-center sm:text-left">
                    {{
                        translateWithDefault('pagination.summary', 'Showing {start} to {end} of {total} {items}', {
                            start: pagination.start,
                            end: pagination.end,
                            total: items.length,
                            items: itemsLabel,
                        })
                    }}
                </span>
                <nav
                    class="flex flex-wrap items-center justify-center sm:gap-1"
                    :aria-label="translateWithDefault('pagination.label', 'Pagination')"
                >
                    <Button
                        variant="ghost"
                        class="px-2 sm:px-2.5"
                        :disabled="currentPage === 1"
                        :aria-controls="id"
                        :title="translateWithDefault('pagination.previous', 'Previous')"
                        @click="currentPage = currentPage - 1"
                    >
                        <IconCheveronLeft class="size-4" />
                        <span class="sr-only">{{ translateWithDefault('pagination.previous', 'Previous') }}</span>
                    </Button>
                    <template v-for="(page, pageIndex) of pagination.pages" :key="pageIndex">
                        <Button
                            v-if="typeof page === 'number'"
                            variant="ghost"
                            class="px-2 sm:px-2.5"
                            :aria-controls="id"
                            :class="{ 'font-bold': currentPage === page }"
                            :aria-current="currentPage === page ? 'page' : undefined"
                            @click="currentPage = page"
                        >
                            {{ page }}
                        </Button>
                        <span v-else class="px-2" aria-hidden="true">{{ page }}</span>
                    </template>
                    <Button
                        variant="ghost"
                        class="px-2 sm:px-2.5"
                        :aria-controls="id"
                        :disabled="currentPage === pagination.totalPages"
                        :title="translateWithDefault('pagination.next', 'Next')"
                        @click="currentPage = currentPage + 1"
                    >
                        <IconCheveronRight class="size-4" />
                        <span class="sr-only">{{ translateWithDefault('pagination.next', 'Next') }}</span>
                    </Button>
                </nav>
            </div>
        </template>
        <slot v-else name="empty" />
    </div>
</template>

<script setup lang="ts" generic="T extends object">
import Button from '@aerogel/core/components/ui/Button.vue';
import Checkbox from '@aerogel/core/components/ui/Checkbox.vue';
import { useSelection } from '@aerogel/core/composables/useSelection';
import { translateWithDefault } from '@aerogel/core/lang/utils';
import { classes } from '@aerogel/core/utils/classes';
import {
    arrayEquals,
    arraySorted,
    arrayWithout,
    clamp,
    deepGet,
    isEmpty,
    isTruthy,
    range,
    uuid,
} from '@noeldemartin/utils';
import type { ArraySortDirection, DeepKeyOf } from '@noeldemartin/utils';
import { Fragment, computed, toRaw, watch, watchEffect } from 'vue';
import type { HTMLAttributes, VNode, VNodeChild, VNodeNormalizedChildren } from 'vue';
import IconListBold from '~icons/ph/list-bold';
import IconSortLargestFirst from '~icons/ph/sort-ascending-bold';
import IconSortSmallestFirst from '~icons/ph/sort-descending-bold';
import IconCheveronLeft from '~icons/zondicons/cheveron-left';
import IconCheveronRight from '~icons/zondicons/cheveron-right';

import type { SortedColumn } from './DataTable';

const ARIA_SORT = {
    asc: 'ascending',
    desc: 'descending',
} as const;

const CellContent = (props: { content: (item: T) => VNodeChild; item: T }) => props.content(props.item);

const {
    items,
    itemKey,
    itemsLabel = 'items',
    itemsPerPage = 10,
    loading,
    selectable,
} = defineProps<{
    items: T[];
    itemsLabel?: string;
    itemKey?: DeepKeyOf<T>;
    itemsPerPage?: number;
    loading?: boolean;
    selectable?: boolean;
}>();
const slots = defineSlots<{ default?(): VNode[]; empty?(): VNode[] }>();
const id = `data-table-${uuid()}`;
const pageModel = defineModel<number>('page', { default: 1 });
const selectedModel = defineModel<string[]>('selected', { default: () => [] });
const selection = useSelection(() => items, { key: () => itemKey });
const sorting = defineModel<SortedColumn<T>[]>('sortBy', { default: () => [] });
const sortingColumns = computed(() => Object.fromEntries(sorting.value.map((s) => [s.field, s.direction])));
const normalizedItemsPerPage = computed(() => Math.max(1, itemsPerPage));
const totalPages = computed(() => Math.max(1, Math.ceil(items.length / normalizedItemsPerPage.value)));
const currentPage = computed({
    get: () => clamp(pageModel.value, 1, totalPages.value),
    set: (page) => (pageModel.value = page),
});

const pagination = computed(() => {
    if (items.length <= normalizedItemsPerPage.value) {
        return;
    }

    return {
        totalPages: totalPages.value,
        start: (currentPage.value - 1) * normalizedItemsPerPage.value + 1,
        end: Math.min(currentPage.value * normalizedItemsPerPage.value, items.length),
        pages: getPaginationPages(totalPages.value, currentPage.value),
    };
});

const sortedItems = computed(() =>
    arraySorted(
        items,
        sorting.value.map(({ field, direction }) => [field as DeepKeyOf<T>, direction] as const),
    ),
);

const filteredItems = computed(() => {
    return sortedItems.value.slice(
        (currentPage.value - 1) * normalizedItemsPerPage.value,
        currentPage.value * normalizedItemsPerPage.value,
    );
});

const selectablePageItems = computed(() => filteredItems.value.filter((item) => selection.isSelectable(item)));
const pageSelection = computed(() => {
    const selectedCount = selectablePageItems.value.filter((item) => selection.isSelected(item)).length;

    if (selectedCount === 0) {
        return 'none';
    }

    if (selectedCount === selectablePageItems.value.length) {
        return 'all';
    }

    return 'some';
});

let rangeSelection = false;
let emittedSelection: string[] | null = null;

const columns = computed(() =>
    flattenVNodes(slots.default?.())
        .map((slot) => {
            if (!slot.props) {
                return;
            }

            const sortable = 'sortable' in slot.props && slot.props.sortable !== false;

            if (sortable && !slot.props.field) {
                return;
            }

            const children = slot.children;
            const field = slot.props.field ? (String(slot.props.field) as DeepKeyOf<T>) : undefined;

            return {
                field,
                sortable,
                header: String(slot.props.header ?? ''),
                class: slot.props.class as HTMLAttributes['class'],
                headerClass: (slot.props.headerClass ?? slot.props['header-class']) as HTMLAttributes['class'],
                content: hasDefaultSlot(children)
                    ? (item: T) => children.default({ item })
                    : (item: T) => {
                          if (!field) {
                              return '-';
                          }

                          const value = deepGet(item, field);

                          return isEmpty(value) ? '-' : String(value);
                      },
            };
        })
        .filter(isTruthy),
);

function hasDefaultSlot(
    children: VNodeNormalizedChildren,
): children is { default: (props: { item: T }) => VNodeChild } {
    return (
        typeof children === 'object' &&
        children !== null &&
        'default' in children &&
        typeof children.default === 'function'
    );
}

function getItemKey(item: T, index: number) {
    return String((itemKey ? deepGet(item, itemKey) : index) ?? index);
}

function setRangeSelection(value: boolean): void {
    rangeSelection = value;
}

function toggleSelection(item: T, value: boolean): void {
    selection.toggle(item, value, { range: rangeSelection, order: sortedItems.value });

    rangeSelection = false;
}

function getPaginationPages(total: number, current: number) {
    if (total <= 7) {
        return range(total).map((index) => index + 1);
    }

    if (current <= 4) {
        return [1, 2, 3, 4, 5, '...', total];
    }

    if (current >= total - 3) {
        return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
    }

    return [1, '...', current - 1, current, current + 1, '...', total];
}

function flattenVNodes(vnodes?: VNode[]): VNode[] {
    if (!vnodes) {
        return [];
    }

    return vnodes.flatMap((vnode) => {
        if (vnode.type === Fragment && Array.isArray(vnode.children)) {
            return flattenVNodes(vnode.children as VNode[]);
        }

        return [vnode];
    });
}

function toggleSort(field?: DeepKeyOf<T>, event?: MouseEvent) {
    if (!field) {
        return;
    }

    pageModel.value = 1;

    const existingSort = sorting.value.find((s) => s.field === field);

    if (!existingSort) {
        if (event?.shiftKey) {
            sorting.value = sorting.value.concat([{ field, direction: 'asc' }]);
        } else {
            sorting.value = [{ field, direction: 'asc' }];
        }
    } else if (existingSort.direction === 'asc') {
        if (event?.shiftKey) {
            sorting.value = sorting.value.map((fieldSort) =>
                fieldSort.field === field ? { ...fieldSort, direction: 'desc' } : fieldSort,
            );
        } else {
            sorting.value = [{ field, direction: 'desc' }];
        }
    } else {
        sorting.value = arrayWithout(sorting.value, existingSort);
    }
}

// Writes from the parent replace the whole selection, but the keys we emit are only the visible subset of the
// selection; so we ignore them when they come back through the model to avoid forgetting hidden selected items.
watch(
    selectedModel,
    (keys) => {
        if (toRaw(keys) !== emittedSelection) {
            selection.replace(keys);
        }
    },
    { immediate: true },
);
watch(selection.keys, (keys) => {
    if (arrayEquals(keys, selectedModel.value)) {
        return;
    }

    emittedSelection = keys;
    selectedModel.value = keys;
});

watchEffect(() => {
    if (!selectable || itemKey) {
        return;
    }

    throw new Error('<DataTable> requires the "item-key" prop when "selectable" is enabled');
});

watchEffect(() => {
    if (loading || pageModel.value === currentPage.value) {
        return;
    }

    pageModel.value = currentPage.value;
});
</script>
