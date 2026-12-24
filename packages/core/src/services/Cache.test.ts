import { DAY_MILLISECONDS, HOUR_MILLISECONDS, PromisedValue, WEEK_MILLISECONDS, after } from '@noeldemartin/utils';
import { describe, expect, expectTypeOf, it, vi } from 'vite-plus/test';
import { reactive, ref } from 'vue';

import Cache from './Cache';
import Events from './Events';

describe('Cache', () => {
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

    it('stores reactive values', async () => {
        // Arrange
        const urls = ref(['https://alice.example/']);
        const user = reactive({ name: 'Alice', storage: { urls: ['https://alice.example/'] } });

        // Act
        await Cache.set('user', user);
        await Cache.set('nested', { user, urls: urls.value });

        // Assert
        const expectedUser = { name: 'Alice', storage: { urls: ['https://alice.example/'] } };

        expect(await Cache.get('user')).toEqual(expectedUser);
        expect(await Cache.get('nested')).toEqual({ user: expectedUser, urls: ['https://alice.example/'] });
    });

    it('stores expiration dates for values with maxAge', async () => {
        // Arrange
        useFakeDate();

        // Act
        await Cache.get('fresh', { refresh: () => 'value', maxAge: HOUR_MILLISECONDS });
        await Cache.get('swr', { refresh: () => 'value', maxAge: HOUR_MILLISECONDS, staleWhileRevalidate: true });
        await Cache.get('forever', { refresh: () => 'value' });
        await Cache.set('manual', 'value', { maxAge: DAY_MILLISECONDS });

        // Assert
        const now = Date.now();

        expect((await Cache.getEntry('fresh'))?.expiresAt).toEqual(new Date(now + HOUR_MILLISECONDS));
        expect((await Cache.getEntry('swr'))?.expiresAt).toEqual(new Date(now + HOUR_MILLISECONDS + WEEK_MILLISECONDS));
        expect((await Cache.getEntry('forever'))?.expiresAt).toBeUndefined();
        expect((await Cache.getEntry('manual'))?.expiresAt).toEqual(new Date(now + DAY_MILLISECONDS));
    });

    it('prunes expired entries', async () => {
        // Arrange
        useFakeDate();

        const listener = vi.fn();

        Events.on('prune-cache', listener);

        await Cache.set('expired', 'value', { maxAge: HOUR_MILLISECONDS });
        await Cache.set('fresh', 'value', { maxAge: DAY_MILLISECONDS });
        await Cache.set('forever', 'value');

        vi.advanceTimersByTime(HOUR_MILLISECONDS);

        // Act
        await Cache.prune();

        // Assert
        expect(await Cache.get('expired')).toBeUndefined();
        expect(await Cache.get('fresh')).toEqual('value');
        expect(await Cache.get('forever')).toEqual('value');
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('prunes at most once a day', async () => {
        // Arrange
        useFakeDate();

        const listener = vi.fn();

        Events.on('prune-cache', listener);

        // Act
        const results = [await Cache.pruneIfNeeded(), await Cache.pruneIfNeeded()];

        vi.advanceTimersByTime(DAY_MILLISECONDS);

        results.push(await Cache.pruneIfNeeded());

        // Assert
        expect(results).toEqual([true, false, true]);
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it('does not notify listeners about the prune marker', async () => {
        // Arrange
        const onUpdated = vi.fn();
        const onDeleted = vi.fn();

        useFakeDate();
        Cache.listeners.add({ onUpdated, onDeleted });

        // Act
        await Cache.pruneIfNeeded();
        vi.advanceTimersByTime(DAY_MILLISECONDS);
        await Cache.pruneIfNeeded();

        // Assert
        expect(onUpdated).not.toHaveBeenCalled();
        expect(onDeleted).not.toHaveBeenCalled();
    });

    function useFakeDate(): void {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    }
});
