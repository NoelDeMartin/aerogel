import { computed, ref, watch } from 'vue';
import type { Ref } from 'vue';

export function computedAsync<T>(getter: () => Promise<T>): Ref<T | undefined> {
    const result = ref<T>();
    const asyncValue = computed(getter);

    watch(asyncValue, async () => (result.value = await asyncValue.value), { immediate: true });

    return result;
}
