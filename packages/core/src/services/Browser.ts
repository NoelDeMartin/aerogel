import Errors from '@aerogel/core/errors/Errors';
import { facade } from '@noeldemartin/utils';

import Service, { HOVER_MEDIA_QUERY, REDUCED_MOTION_MEDIA_QUERY } from './Browser.state';

function getBrowserName(): 'chrome' | 'edge' | 'other' {
    const userAgent = navigator.userAgent;

    if (userAgent.includes('Edg/')) {
        return 'edge';
    }

    if (userAgent.includes('Chrome/')) {
        return 'chrome';
    }

    return 'other';
}

export class BrowserService extends Service {
    public readonly name: 'chrome' | 'edge' | 'other' = getBrowserName();
    private wakeLock: Promise<void | { release(): Promise<void> }> | null = null;
    private screenLockCount = 0;

    public async withScreenLock<T>(operation: () => Promise<T> | T): Promise<T> {
        this.acquireScreenLock();

        try {
            return await operation();
        } finally {
            this.releaseScreenLock();
        }
    }

    public acquireScreenLock(): void {
        this.screenLockCount++;

        this.acquireWakeLock();
    }

    public releaseScreenLock(): void {
        if (this.screenLockCount === 0) {
            return;
        }

        this.screenLockCount--;

        if (this.screenLockCount === 0) {
            this.releaseWakeLock();
        }
    }

    public async share(data: ShareData): Promise<void> {
        if (!this.supportsSharing) {
            throw new Error('Sharing is not supported in this browser');
        }

        try {
            await navigator.share(data);
        } catch (error) {
            if (this.isShareDismissal(error)) {
                return;
            }

            throw error;
        }
    }

    protected override async boot(): Promise<void> {
        this.watchMediaQuery(HOVER_MEDIA_QUERY, (supportsHover) => this.setState({ supportsHover }));
        this.watchMediaQuery(REDUCED_MOTION_MEDIA_QUERY, (prefersReducedMotion) =>
            this.setState({ prefersReducedMotion }),
        );
        this.watchNetwork();

        await this.watchWakeLock();
    }

    private isShareDismissal(error: unknown): boolean {
        return error instanceof DOMException && error.name === 'AbortError';
    }

    private watchMediaQuery(query: string, onChange: (matches: boolean) => void): void {
        if (!globalThis.matchMedia) {
            return;
        }

        const media = globalThis.matchMedia(query);
        const listener = () => onChange(media.matches);

        media.addEventListener('change', listener);
        this.onDestroy(() => media.removeEventListener('change', listener));
    }

    private async watchWakeLock(): Promise<void> {
        const listener = () => {
            if (this.screenLockCount === 0) {
                return;
            }

            switch (document.visibilityState) {
                case 'hidden':
                    this.releaseWakeLock();

                    break;
                case 'visible':
                    this.acquireWakeLock();

                    break;
            }
        };

        document.addEventListener('visibilitychange', listener);
        this.onDestroy(() => document.removeEventListener('visibilitychange', listener));
    }

    private watchNetwork(): void {
        const onOnline = () => this.setState({ online: true });
        const onOffline = () => this.setState({ online: false });

        this.setState({ online: navigator.onLine ?? true });

        globalThis.addEventListener('online', onOnline);
        globalThis.addEventListener('offline', onOffline);

        this.onDestroy(() => {
            globalThis.removeEventListener('online', onOnline);
            globalThis.removeEventListener('offline', onOffline);
        });
    }

    private acquireWakeLock(): void {
        if (
            this.wakeLock ||
            this.screenLockCount === 0 ||
            !this.supportsWakeLocking ||
            document.visibilityState === 'hidden'
        ) {
            return;
        }

        try {
            const request = navigator.wakeLock.request('screen').catch((error) => {
                if (this.wakeLock === request) {
                    this.wakeLock = null;
                }

                Errors.reportDevelopmentError(error, 'Could not acquire wake lock');
            });

            this.wakeLock = request;
        } catch (error) {
            Errors.reportDevelopmentError(error, 'Could not acquire wake lock');
        }
    }

    private releaseWakeLock(): void {
        if (!this.wakeLock) {
            return;
        }

        void this.wakeLock.then((lock) => lock?.release());

        this.wakeLock = null;
    }
}

export default facade(BrowserService);
