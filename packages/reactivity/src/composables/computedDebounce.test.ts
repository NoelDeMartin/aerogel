import { after } from '@noeldemartin/utils';
import { describe, expect, it } from 'vite-plus/test';
import { effectScope, ref } from 'vue';

import { computedDebounce } from './computedDebounce';

describe('computedDebounce', () => {
    it('computes debounced state', async () => {
        // Initial
        const state = ref(0);
        const value = computedDebounce({ delay: 90 }, () => state.value);

        expect(value.value).toBe(null);

        await after({ ms: 100 });

        expect(value.value).toBe(0);

        // Update
        state.value = 42;

        expect(value.value).toBe(0);

        await after({ ms: 100 });

        expect(value.value).toBe(42);

        // Debounced Update
        state.value = 23;

        expect(value.value).toBe(42);

        await after({ ms: 50 });

        state.value = 32;

        await after({ ms: 50 });

        expect(value.value).toBe(42);

        await after({ ms: 100 });

        expect(value.value).toBe(32);
    });

    it('applies updates immediately when shouldDebounce returns false', async () => {
        const state = ref<string[] | null>(null);
        const value = computedDebounce(
            {
                delay: 90,
                shouldDebounce: (next, prev) => Boolean(next && prev),
            },
            () => state.value,
        );

        expect(value.value).toBeNull();

        // First non-null value applies immediately (prev is null)
        state.value = ['a', 'b', 'c'];

        expect(value.value).toEqual(['a', 'b', 'c']);

        // Subsequent updates are debounced
        state.value = ['c', 'a', 'b'];

        expect(value.value).toEqual(['a', 'b', 'c']);

        await after({ ms: 100 });

        expect(value.value).toEqual(['c', 'a', 'b']);

        // Transitioning back to null applies immediately and cancels pending updates
        state.value = ['b', 'c', 'a'];
        state.value = null;

        expect(value.value).toBeNull();

        await after({ ms: 100 });

        expect(value.value).toBeNull();
    });

    it('applies updates immediately when delay is 0', () => {
        const state = ref(1);
        const value = computedDebounce({ delay: 0 }, () => state.value);

        expect(value.value).toBe(1);

        state.value = 2;

        expect(value.value).toBe(2);
    });

    it('cancels pending updates on scope dispose', async () => {
        const scope = effectScope();
        const state = ref(1);
        const value = scope.run(() => computedDebounce({ delay: 90, initial: 0 }, () => state.value))!;

        expect(value.value).toBe(0);

        scope.stop();

        await after({ ms: 100 });

        expect(value.value).toBe(0);
    });
});
