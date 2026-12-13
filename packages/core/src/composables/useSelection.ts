import { arrayEquals, deepGet, fail } from '@noeldemartin/utils';
import type { DeepKeyOf } from '@noeldemartin/utils';
import { computed, shallowRef, toValue } from 'vue';
import type { ComputedRef, MaybeRefOrGetter } from 'vue';

export interface SelectionOptions<T extends object> {
    key: MaybeRefOrGetter<DeepKeyOf<T> | undefined>;
}

export interface SelectionToggleOptions<T extends object> {
    range?: boolean;
    order?: T[];
}

export interface Selection<T extends object> {
    keys: ComputedRef<string[]>;
    items: ComputedRef<T[]>;
    getKey(item: T): string | null;
    isSelectable(item: T): boolean;
    isSelected(item: T): boolean;
    toggle(item: T, value: boolean, options?: SelectionToggleOptions<T>): void;
    toggleMany(items: T[], value: boolean): void;
    replace(keys: string[]): void;
    selectAll(): void;
    clear(): void;
}

export function useSelection<T extends object>(
    items: MaybeRefOrGetter<T[]>,
    options: SelectionOptions<T>,
): Selection<T> {
    const selectedKeys = shallowRef(new Set<string>());
    const lastToggledKey = shallowRef<string | null>(null);
    const visibleItems = computed(() => toValue(items).filter((item) => isSelected(item)));
    const visibleKeys = computed<string[]>((previous) => {
        const keys = visibleItems.value.map((item) => getKey(item) as string);

        return previous && arrayEquals(previous, keys) ? previous : keys;
    });

    function getKey(item: T): string | null {
        const key = toValue(options.key) ?? fail<DeepKeyOf<T>>('Selection requires items to be keyed');
        const value = deepGet(item, key);

        return value === null || value === undefined ? null : String(value);
    }

    function isSelectable(item: T): boolean {
        return getKey(item) !== null;
    }

    function isSelected(item: T): boolean {
        if (selectedKeys.value.size === 0) {
            return false;
        }

        const key = getKey(item);

        return key !== null && selectedKeys.value.has(key);
    }

    function update(keys: string[], value: boolean): void {
        const updatedKeys = new Set(selectedKeys.value);

        for (const key of keys) {
            if (value) {
                updatedKeys.add(key);
            } else {
                updatedKeys.delete(key);
            }
        }

        selectedKeys.value = updatedKeys;
    }

    function getKeys(targets: T[]): string[] {
        return targets.map((target) => getKey(target)).filter((key): key is string => key !== null);
    }

    function getRange(item: T, order: T[]): T[] {
        const keys = order.map((target) => getKey(target));
        const anchorIndex = lastToggledKey.value === null ? -1 : keys.indexOf(lastToggledKey.value);
        const itemIndex = keys.indexOf(getKey(item));

        if (anchorIndex === -1 || itemIndex === -1) {
            return [item];
        }

        return order.slice(Math.min(anchorIndex, itemIndex), Math.max(anchorIndex, itemIndex) + 1);
    }

    function toggle(item: T, value: boolean, toggleOptions: SelectionToggleOptions<T> = {}): void {
        const key = getKey(item) ?? fail<string>('Cannot select an item without key');
        const targets = toggleOptions.range ? getRange(item, toggleOptions.order ?? toValue(items)) : [item];

        update(getKeys(targets), value);

        lastToggledKey.value = key;
    }

    function toggleMany(targets: T[], value: boolean): void {
        update(getKeys(targets), value);

        lastToggledKey.value = null;
    }

    function replace(keys: string[]): void {
        selectedKeys.value = new Set(keys);
        lastToggledKey.value = null;
    }

    function selectAll(): void {
        replace(getKeys(toValue(items)));
    }

    function clear(): void {
        replace([]);
    }

    return {
        keys: visibleKeys,
        items: visibleItems,
        getKey,
        isSelectable,
        isSelected,
        toggle,
        toggleMany,
        replace,
        selectAll,
        clear,
    };
}
