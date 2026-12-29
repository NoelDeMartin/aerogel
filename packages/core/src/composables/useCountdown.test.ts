import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { effectScope, nextTick, shallowRef } from 'vue';

import { useCountdown } from './useCountdown';

describe('useCountdown', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    it('counts the seconds left', () => {
        // Arrange
        const date = new Date(Date.now() + 2_300);

        // Act & Assert
        const seconds = effectScope().run(() => useCountdown(date))!;
        expect(seconds.value).toBe(3);

        vi.advanceTimersByTime(300);
        expect(seconds.value).toBe(2);

        vi.advanceTimersByTime(1_000);
        expect(seconds.value).toBe(1);

        vi.advanceTimersByTime(1_000);
        expect(seconds.value).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('follows date changes', async () => {
        // Arrange
        const date = shallowRef<Date | null>(new Date(Date.now() + 5_000));
        const seconds = effectScope().run(() => useCountdown(date))!;

        // Act & Assert
        date.value = new Date(Date.now() + 40_000);
        await nextTick();
        expect(seconds.value).toBe(40);
        expect(vi.getTimerCount()).toBe(1);

        date.value = null;
        await nextTick();
        expect(seconds.value).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('stops counting when the scope is disposed', () => {
        // Arrange
        const scope = effectScope();

        scope.run(() => useCountdown(new Date(Date.now() + 5_000)));

        // Act
        scope.stop();

        // Assert
        expect(vi.getTimerCount()).toBe(0);
    });
});
