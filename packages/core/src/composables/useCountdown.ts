import { onScopeDispose, readonly, ref, toValue, watch } from 'vue';
import type { MaybeRefOrGetter, Ref } from 'vue';

export function useCountdown(date: MaybeRefOrGetter<Date | null | undefined>): Readonly<Ref<number>> {
    const seconds = ref(0);
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const update = () => {
        const remaining = Math.max((toValue(date)?.getTime() ?? 0) - Date.now(), 0);

        clearTimeout(timeout);

        seconds.value = Math.ceil(remaining / 1000);

        if (remaining > 0) {
            timeout = setTimeout(update, remaining % 1000 || 1000);
        }
    };

    watch(() => toValue(date), update, { immediate: true });
    onScopeDispose(() => clearTimeout(timeout));

    return readonly(seconds);
}
