import { debounce } from '@noeldemartin/utils';
import { getCurrentScope, onScopeDispose, ref, watchEffect } from 'vue';
import type { ComputedGetter, ComputedRef, Ref } from 'vue';

export interface ComputedDebounceOptions<T> {
    initial?: T;
    delay?: number;
    shouldDebounce?: (next: T, prev: T | null) => boolean;
}

export function computedDebounce<T>(
    options: ComputedDebounceOptions<T> & { initial: T },
    getter: ComputedGetter<T>,
): ComputedRef<T>;
export function computedDebounce<T>(
    options: ComputedDebounceOptions<T>,
    getter: ComputedGetter<T>,
): ComputedRef<T | null>;
export function computedDebounce<T>(getter: ComputedGetter<T>): ComputedRef<T | null>;
export function computedDebounce<T>(
    optionsOrGetter: ComputedGetter<T> | ComputedDebounceOptions<T>,
    inputGetter?: ComputedGetter<T>,
): ComputedRef<T | null> {
    const inputOptions = inputGetter ? (optionsOrGetter as ComputedDebounceOptions<T>) : {};
    const getter = inputGetter ?? (optionsOrGetter as ComputedGetter<T>);
    const delay = inputOptions.delay ?? 300;
    let current: T | null = inputOptions.initial ?? null;
    const state = ref(current) as Ref<T | null>;
    const apply = (value: T) => {
        current = value;
        state.value = value;
    };
    const update = debounce(apply, delay);

    watchEffect(
        () => {
            const next = getter();
            const shouldDebounce = delay > 0 && (inputOptions.shouldDebounce?.(next, current) ?? true);

            if (shouldDebounce) {
                update(next);

                return;
            }

            update.cancel();
            apply(next);
        },
        { flush: 'sync' },
    );

    getCurrentScope() && onScopeDispose(() => update.cancel());

    return state as unknown as ComputedRef<T | null>;
}
