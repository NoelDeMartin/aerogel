import { PromisedValue } from '@noeldemartin/utils';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { BrowserService } from './Browser';
import { HOVER_MEDIA_QUERY, REDUCED_MOTION_MEDIA_QUERY } from './Browser.state';
import { destroyServices } from './registry';
import { resetPiniaStore } from './store';

describe('Browser', () => {
    let browser: BrowserService;
    let hoverMedia: EventTarget & { matches: boolean };
    let reducedMotionMedia: EventTarget & { matches: boolean };
    let visibilityState: DocumentVisibilityState;
    let share: ReturnType<typeof vi.fn<(data: ShareData) => Promise<void>>>;
    let release: ReturnType<typeof vi.fn<() => Promise<void>>>;
    let request: ReturnType<typeof vi.fn<(kind: string) => Promise<{ release(): Promise<void> }>>>;

    beforeEach(async () => {
        hoverMedia = Object.assign(new EventTarget(), { matches: false });
        reducedMotionMedia = Object.assign(new EventTarget(), { matches: false });
        visibilityState = 'visible';
        share = vi.fn(async () => {});
        release = vi.fn(async () => {});
        request = vi.fn(async () => ({ release }));

        vi.stubGlobal(
            'matchMedia',
            (query: string) =>
                ({ [HOVER_MEDIA_QUERY]: hoverMedia, [REDUCED_MOTION_MEDIA_QUERY]: reducedMotionMedia })[query],
        );
        vi.stubGlobal('navigator', { userAgent: navigator.userAgent, onLine: true, share, wakeLock: { request } });
        vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibilityState);

        resetPiniaStore();
        browser = new BrowserService();
        await browser.launch();
    });

    it('updates hover support when the media query changes', () => {
        // Arrange
        expect(browser.supportsHover).toBe(false);

        // Act
        hoverMedia.matches = true;
        hoverMedia.dispatchEvent(new Event('change'));

        // Assert
        expect(browser.supportsHover).toBe(true);
    });

    it('updates reduced motion preference when the media query changes', () => {
        // Arrange
        expect(browser.prefersReducedMotion).toBe(false);

        // Act
        reducedMotionMedia.matches = true;
        reducedMotionMedia.dispatchEvent(new Event('change'));

        // Assert
        expect(browser.prefersReducedMotion).toBe(true);
    });

    it('starts online and follows offline and online events', () => {
        // Arrange
        expect(browser.online).toBe(true);

        // Act - Disconnect
        globalThis.dispatchEvent(new Event('offline'));

        // Assert - Disconnected
        expect(browser.online).toBe(false);

        // Act - Reconnect
        globalThis.dispatchEvent(new Event('online'));

        // Assert - Reconnected
        expect(browser.online).toBe(true);
    });

    it('stops responding to media query and network events after teardown', async () => {
        // Arrange
        await destroyServices();

        // Act
        hoverMedia.matches = true;
        hoverMedia.dispatchEvent(new Event('change'));
        reducedMotionMedia.matches = true;
        reducedMotionMedia.dispatchEvent(new Event('change'));
        globalThis.dispatchEvent(new Event('offline'));

        // Assert
        expect(browser.supportsHover).toBe(false);
        expect(browser.prefersReducedMotion).toBe(false);
        expect(browser.online).toBe(true);
    });

    it('holds a screen wake lock during an operation and returns its result', async () => {
        // Act
        const result = await browser.withScreenLock(() => {
            expect(request).toHaveBeenCalledExactlyOnceWith('screen');
            expect(release).not.toHaveBeenCalled();

            return 'done';
        });

        // Assert
        expect(result).toBe('done');
        await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(1));
    });

    it('releases the screen wake lock when an operation rejects', async () => {
        // Arrange
        const error = new Error('operation failed');

        // Act & Assert
        await expect(browser.withScreenLock(() => Promise.reject(error))).rejects.toBe(error);
        await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(1));
    });

    it('shares one screen wake lock across nested and overlapping operations', async () => {
        // Arrange
        const finishFirst = new PromisedValue<void>();
        const finishSecond = new PromisedValue<void>();
        const first = browser.withScreenLock(() => browser.withScreenLock(() => finishFirst));
        const second = browser.withScreenLock(() => finishSecond);

        // Act - Finish the first operation
        finishFirst.resolve();
        await first;

        // Assert - The second operation still holds the lock
        expect(request).toHaveBeenCalledTimes(1);
        expect(release).not.toHaveBeenCalled();

        // Act - Finish the second operation
        finishSecond.resolve();
        await second;

        // Assert - Both operations have finished
        await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(1));
    });

    it('releases and reacquires the screen wake lock as visibility changes', async () => {
        // Arrange
        browser.acquireScreenLock();

        // Act - Hide the document
        changeVisibility('hidden');

        // Assert - The lock is released
        await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(1));

        // Act - Show the document
        changeVisibility('visible');

        // Assert - The lock is reacquired
        expect(request).toHaveBeenCalledTimes(2);

        // Act - Release the screen lock
        browser.releaseScreenLock();

        // Assert - The reacquired lock is released
        await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(2));
    });

    it('can acquire a screen wake lock after an extra release', async () => {
        // Arrange
        browser.releaseScreenLock();

        // Act
        browser.acquireScreenLock();
        browser.releaseScreenLock();

        // Assert
        expect(request).toHaveBeenCalledExactlyOnceWith('screen');
        await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(1));
    });

    it('shares data and ignores dismissed dialogs', async () => {
        // Arrange
        const data = { title: 'Example', url: 'https://example.com' };

        share.mockRejectedValueOnce(new DOMException('Share canceled', 'AbortError'));

        // Act & Assert
        await expect(browser.share(data)).resolves.toBeUndefined();
        expect(share).toHaveBeenCalledExactlyOnceWith(data);
    });

    it('rejects when sharing fails', async () => {
        // Arrange
        const error = new DOMException('Permission denied', 'NotAllowedError');

        share.mockRejectedValueOnce(error);

        // Act & Assert
        await expect(browser.share({ url: 'https://example.com' })).rejects.toBe(error);
    });

    function changeVisibility(state: DocumentVisibilityState): void {
        visibilityState = state;
        document.dispatchEvent(new Event('visibilitychange'));
    }
});
