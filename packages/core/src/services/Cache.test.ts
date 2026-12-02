import 'fake-indexeddb/auto';
import { HOUR_MILLISECONDS, PromisedValue, after } from '@noeldemartin/utils';
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vite-plus/test';

import Cache from './Cache';

describe('Cache', () => {
    beforeEach(async () => {
        vi.useRealTimers();

        await Cache.clear();
    });

    it('returns undefined when key is missing', async () => {
        // Act
        const value = await Cache.get<string>('missing');

        // Assert
        expect(value).toBeUndefined();
        expectTypeOf(value).toEqualTypeOf<string | undefined>();
    });

    it('returns cached values without calling refresh', async () => {
        // Arrange
        await Cache.set('foo', 'bar');

        const refresh = vi.fn(() => 'refreshed');

        // Act
        const value = await Cache.get('foo', { refresh });

        // Assert
        expect(value).toEqual('bar');
        expect(refresh).not.toHaveBeenCalled();
        expectTypeOf(value).toEqualTypeOf<string>();
    });

    it('refreshes and caches missing values', async () => {
        // Arrange
        const refresh = vi.fn(async () => 'refreshed');

        // Act
        const value = await Cache.get('foo', { refresh });

        // Assert
        expect(value).toEqual('refreshed');
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(await Cache.get('foo')).toEqual('refreshed');
        expectTypeOf(value).toEqualTypeOf<string>();
    });

    it('returns fresh values within maxAge without calling refresh', async () => {
        // Arrange
        useFakeDate();

        const refresh = vi.fn().mockResolvedValueOnce('first').mockResolvedValueOnce('second');

        await Cache.get('foo', { refresh, maxAge: HOUR_MILLISECONDS });

        // Act
        vi.advanceTimersByTime(HOUR_MILLISECONDS - 1);

        const value = await Cache.get('foo', { refresh, maxAge: HOUR_MILLISECONDS });

        // Assert
        expect(value).toEqual('first');
        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('refreshes stale values when staleWhileRevalidate is false', async () => {
        // Arrange
        useFakeDate();

        const refresh = vi.fn().mockResolvedValueOnce('first').mockResolvedValueOnce('second');

        await Cache.get('foo', { refresh, maxAge: HOUR_MILLISECONDS });

        // Act
        vi.advanceTimersByTime(HOUR_MILLISECONDS);

        const value = await Cache.get('foo', { refresh, maxAge: HOUR_MILLISECONDS });

        // Assert
        expect(value).toEqual('second');
        expect(refresh).toHaveBeenCalledTimes(2);
        expect(await Cache.get('foo')).toEqual('second');
    });

    it('returns undefined for stale values when refresh is not provided', async () => {
        // Arrange
        useFakeDate();

        await Cache.set('foo', 'bar');
        vi.advanceTimersByTime(HOUR_MILLISECONDS);

        // Act & Assert
        expect(await Cache.get('foo', { maxAge: HOUR_MILLISECONDS })).toBeUndefined();
        expect(await Cache.get('foo', { maxAge: HOUR_MILLISECONDS, staleWhileRevalidate: true })).toEqual('bar');
    });

    it('returns stale values and refreshes in the background when staleWhileRevalidate is true', async () => {
        // Arrange
        useFakeDate();

        const pendingRefresh = new PromisedValue<string>();
        const refresh = vi.fn(() => pendingRefresh);

        await Cache.set('foo', 'stale');
        vi.advanceTimersByTime(HOUR_MILLISECONDS);

        // Act
        const value = await Cache.get('foo', {
            refresh,
            maxAge: HOUR_MILLISECONDS,
            staleWhileRevalidate: true,
        });

        // Assert - returns stale immediately
        expect(value).toEqual('stale');
        expect(refresh).toHaveBeenCalledTimes(1);

        // Act - background refresh completes
        pendingRefresh.resolve('fresh');
        await after();

        // Assert - cache is updated
        expect(await Cache.get('foo')).toEqual('fresh');
    });

    it('awaits refresh when key is missing even if staleWhileRevalidate is true', async () => {
        // Arrange
        const refresh = vi.fn(async () => 'refreshed');

        // Act
        const value = await Cache.get('foo', {
            refresh,
            maxAge: HOUR_MILLISECONDS,
            staleWhileRevalidate: true,
        });

        // Assert
        expect(value).toEqual('refreshed');
        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('deduplicates concurrent in-flight refreshes for the same key', async () => {
        // Arrange
        const refreshStarted = new PromisedValue<void>();
        const pendingRefresh = new PromisedValue<string>();
        const refresh = vi.fn(() => {
            refreshStarted.resolve();

            return pendingRefresh;
        });

        // Act
        const firstPromise = Cache.get('concurrent', { refresh });
        const secondPromise = Cache.get('concurrent', { refresh });

        await refreshStarted;
        pendingRefresh.resolve('shared');

        const [first, second] = await Promise.all([firstPromise, secondPromise]);

        // Assert
        expect(first).toEqual('shared');
        expect(second).toEqual('shared');
        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('propagates refresh errors and allows retries', async () => {
        // Arrange
        const refresh = vi.fn().mockRejectedValueOnce(new Error('network error')).mockResolvedValueOnce('recovered');

        // Act & Assert
        await expect(Cache.get('foo', { refresh })).rejects.toThrow('network error');
        expect(await Cache.get('foo')).toBeUndefined();
        expect(await Cache.get('foo', { refresh })).toEqual('recovered');
        expect(refresh).toHaveBeenCalledTimes(2);
    });

    it('handles background refresh errors without throwing when staleWhileRevalidate is true', async () => {
        // Arrange
        useFakeDate();

        await Cache.set('foo', 'stale');
        vi.advanceTimersByTime(HOUR_MILLISECONDS);

        const refresh = vi.fn().mockRejectedValueOnce(new Error('background error'));

        // Act
        const value = await Cache.get('foo', {
            refresh,
            maxAge: HOUR_MILLISECONDS,
            staleWhileRevalidate: true,
        });

        await after();

        // Assert
        expect(value).toEqual('stale');
        expect(await Cache.get('foo')).toEqual('stale');
    });

    it('does not write stale in-flight refresh results after delete', async () => {
        // Arrange
        const refreshStarted = new PromisedValue<void>();
        const pendingRefresh = new PromisedValue<string>();
        const refresh = vi.fn(() => {
            refreshStarted.resolve();

            return pendingRefresh;
        });

        // Act
        const getPromise = Cache.get('foo', { refresh });

        await refreshStarted;
        await Cache.delete('foo');

        pendingRefresh.resolve('stale-result');

        // Assert
        expect(await getPromise).toEqual('stale-result');
        expect(await Cache.get('foo')).toBeUndefined();
    });

    it('does not write stale in-flight refresh results after clear', async () => {
        // Arrange
        const refreshStarted = new PromisedValue<void>();
        const pendingRefresh = new PromisedValue<string>();
        const refresh = vi.fn(() => {
            refreshStarted.resolve();

            return pendingRefresh;
        });

        // Act
        const getPromise = Cache.get('foo', { refresh });

        await refreshStarted;
        await Cache.clear();

        pendingRefresh.resolve('stale-result');

        // Assert
        expect(await getPromise).toEqual('stale-result');
        expect(await Cache.get('foo')).toBeUndefined();
    });

    function useFakeDate(): void {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    }
});
