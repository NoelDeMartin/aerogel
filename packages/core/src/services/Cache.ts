import Errors from '@aerogel/core/errors/Errors';
import Events from '@aerogel/core/services/Events';
import Service from '@aerogel/core/services/Service';
import { appNamespace } from '@aerogel/core/utils/app';
import { IndexedDBMap, ListenersManager, PromisedValue, facade, toError } from '@noeldemartin/utils';
import type { Listeners } from '@noeldemartin/utils';

export interface CacheEntry<T = unknown> {
    value: T;
    updatedAt: Date;
}

export interface CacheGetOptions<T = unknown> {
    refresh?: () => T | Promise<T>;
    maxAge?: number;
    staleWhileRevalidate?: boolean;
}

export interface CacheListener {
    onUpdated?(key: string, entry: CacheEntry): unknown;
    onDeleted?(key: string): unknown;
    onCleared?(): unknown;
}

export class CacheService extends Service {
    private storage: IndexedDBMap<CacheEntry> | null = null;
    private cacheListeners = new ListenersManager<CacheListener>();
    private pendingRefreshes = new Map<string, PromisedValue<unknown>>();

    public get listeners(): Listeners<CacheListener> {
        return this.cacheListeners;
    }

    public async get<T>(key: string): Promise<T | undefined>;
    public async get<T>(key: string, options: CacheGetOptions<T> & { refresh: () => T | Promise<T> }): Promise<T>;
    public async get<T>(key: string, options?: CacheGetOptions<T>): Promise<T | undefined>;
    public async get<T>(key: string, options: CacheGetOptions<T> = {}): Promise<T | undefined> {
        const { refresh, maxAge, staleWhileRevalidate = false } = options;
        const entry = await this.getEntry<T>(key);

        if (entry) {
            const stale = maxAge !== undefined && Date.now() - entry.updatedAt.getTime() >= maxAge;

            if (!stale) {
                return entry.value;
            }

            if (staleWhileRevalidate) {
                if (refresh) {
                    this.refreshAndStore(key, refresh).catch((error) =>
                        Errors.reportDevelopmentError(error, `Could not refresh '${key}' in cache`),
                    );
                }

                return entry.value;
            }
        }

        if (!refresh) {
            return undefined;
        }

        return this.refreshAndStore(key, refresh);
    }

    public async getEntry<T>(key: string): Promise<CacheEntry<T> | undefined> {
        return (await this.getStorage().get(key)) as CacheEntry<T> | undefined;
    }

    public async set(key: string, value: unknown): Promise<void> {
        const entry: CacheEntry = { value, updatedAt: new Date() };

        await this.getStorage().set(key, entry);
        await this.cacheListeners.emit('onUpdated', key, entry);
    }

    public async delete(key: string): Promise<void> {
        this.pendingRefreshes.delete(key);

        await this.getStorage().delete(key);
        await this.cacheListeners.emit('onDeleted', key);
    }

    public async clear(): Promise<void> {
        await Promise.all([this.clearStorage(), Events.emit('clear-cache')]);
    }

    protected override async boot(): Promise<void> {
        Events.on('purge-storage', () => this.clearStorage());
    }

    private async refreshAndStore<T>(key: string, refresh: () => T | Promise<T>): Promise<T> {
        const pending = this.pendingRefreshes.get(key) as PromisedValue<T> | undefined;

        if (pending) {
            return pending;
        }

        const promisedValue = new PromisedValue<T>();

        this.pendingRefreshes.set(key, promisedValue);

        try {
            const value = await refresh();

            if (this.pendingRefreshes.get(key) === promisedValue) {
                await this.set(key, value);
            }

            promisedValue.resolve(value);
        } catch (error) {
            promisedValue.reject(toError(error));
        } finally {
            if (this.pendingRefreshes.get(key) === promisedValue) {
                this.pendingRefreshes.delete(key);
            }
        }

        return promisedValue;
    }

    private async clearStorage(): Promise<void> {
        this.pendingRefreshes.clear();

        await this.getStorage().clear();
        await this.cacheListeners.emit('onCleared');
    }

    private getStorage(): IndexedDBMap<CacheEntry> {
        return (this.storage ??= new IndexedDBMap(`${appNamespace()}-cache`));
    }
}

export default facade(CacheService);

declare module '@aerogel/core/services/Events' {
    export interface EventsPayload {
        'clear-cache': void;
    }
}
