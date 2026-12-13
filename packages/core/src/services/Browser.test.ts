import { PromisedValue } from '@noeldemartin/utils';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { BrowserService } from './Browser';

describe('Browser', () => {
    let browser: BrowserService;
    let release: ReturnType<typeof vi.fn<() => Promise<void>>>;
    let request: ReturnType<typeof vi.fn<() => Promise<{ release(): Promise<void> }>>>;
    let visibilityState: DocumentVisibilityState;
    const hoverMedia = Object.assign(new EventTarget(), { matches: false });

    beforeAll(async () => {
        vi.stubGlobal('matchMedia', (query: string) => (query === '(hover: hover)' ? hoverMedia : null));

        Object.defineProperty(navigator, 'wakeLock', {
            configurable: true,
            value: { request: vi.fn() },
        });

        browser = new BrowserService();

        await browser.launch();
    });

    afterAll(() => {
        vi.unstubAllGlobals();
    });

    beforeEach(() => {
        visibilityState = 'visible';
        release = vi.fn(async () => {});
        request = vi.fn(async () => ({ release }));

        vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibilityState);
        Object.defineProperty(navigator, 'wakeLock', {
            configurable: true,
            value: { request },
        });
    });

    it('detects hover support and follows media query changes', () => {
        // Assert
        expect(browser.supportsHover).toBe(false);

        // Act
        hoverMedia.matches = true;
        hoverMedia.dispatchEvent(new Event('change'));

        // Assert
        expect(browser.supportsHover).toBe(true);

        // Act
        hoverMedia.matches = false;
        hoverMedia.dispatchEvent(new Event('change'));

        // Assert
        expect(browser.supportsHover).toBe(false);
    });

    it('acquires and releases screen wake lock around an operation', async () => {
        // Act
        const result = await browser.withScreenLock(async () => {
            await Promise.resolve();

            expect(request).toHaveBeenCalledTimes(1);
            expect(request).toHaveBeenCalledWith('screen');
            expect(release).not.toHaveBeenCalled();

            return 'done';
        });

        await Promise.resolve();

        // Assert
        expect(result).toBe('done');
        expect(release).toHaveBeenCalledTimes(1);
    });

    it('releases screen wake lock when an operation throws', async () => {
        // Act & Assert
        await expect(
            browser.withScreenLock(async () => {
                await Promise.resolve();

                throw new Error('boom');
            }),
        ).rejects.toThrow('boom');

        await Promise.resolve();

        expect(request).toHaveBeenCalledTimes(1);
        expect(release).toHaveBeenCalledTimes(1);
    });

    it('keeps the screen wake lock active for nested and overlapping calls until all finish', async () => {
        // Arrange
        const first = new PromisedValue<void>();
        const second = new PromisedValue<void>();

        // Act - Start nested and overlapping locks
        const firstLock = browser.withScreenLock(async () => {
            await browser.withScreenLock(async () => {
                await Promise.resolve();
            });

            await first;
        });
        const secondLock = browser.withScreenLock(() => second);
        await Promise.resolve();

        // Assert
        expect(request).toHaveBeenCalledTimes(1);
        expect(release).not.toHaveBeenCalled();

        // Act - Finish first lock
        first.resolve();
        await firstLock;
        await Promise.resolve();

        // Assert - Still locked
        expect(release).not.toHaveBeenCalled();

        // Act - Finish second lock
        second.resolve();
        await secondLock;
        await Promise.resolve();

        // Assert - Released
        expect(release).toHaveBeenCalledTimes(1);
    });

    it('releases and re-acquires the wake lock on visibility changes while locked', async () => {
        // Arrange
        const done = new PromisedValue<void>();
        const lock = browser.withScreenLock(() => done);
        await Promise.resolve();

        // Act - Hide document
        visibilityState = 'hidden';
        document.dispatchEvent(new Event('visibilitychange'));
        await Promise.resolve();

        // Assert
        expect(release).toHaveBeenCalledTimes(1);

        // Act - Show document again
        visibilityState = 'visible';
        document.dispatchEvent(new Event('visibilitychange'));
        await Promise.resolve();

        // Assert
        expect(request).toHaveBeenCalledTimes(2);

        // Act - Finish operation
        done.resolve();
        await lock;
        await Promise.resolve();

        // Assert
        expect(release).toHaveBeenCalledTimes(2);
    });

    it('acquires and releases screen wake locks directly and ignores extra releases', async () => {
        // Act
        browser.acquireScreenLock();
        browser.acquireScreenLock();
        await Promise.resolve();

        // Assert
        expect(request).toHaveBeenCalledTimes(1);

        // Act
        browser.releaseScreenLock();
        await Promise.resolve();

        // Assert
        expect(release).not.toHaveBeenCalled();

        // Act
        browser.releaseScreenLock();
        browser.releaseScreenLock();
        await Promise.resolve();

        // Assert
        expect(release).toHaveBeenCalledTimes(1);

        // Act - Subsequent acquire still works after extra release
        browser.acquireScreenLock();
        await Promise.resolve();

        // Assert
        expect(request).toHaveBeenCalledTimes(2);

        // Cleanup
        browser.releaseScreenLock();
        await Promise.resolve();
    });
});
