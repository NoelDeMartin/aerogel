import Errors from '@aerogel/core/errors/Errors';
import Events from '@aerogel/core/services/Events';
import Service from '@aerogel/core/services/Service';
import { appNamespace } from '@aerogel/core/utils/app';
import { withoutProxies } from '@aerogel/core/utils/proxies';
import {
    DAY_MILLISECONDS,
    IndexedDBMap,
    ListenersManager,
    PromisedValue,
    WEEK_MILLISECONDS,
    facade,
    toError,
} from '@noeldemartin/utils';
import type { Listeners } from '@noeldemartin/utils';

const PRUNED_KEY = 'aerogel:cache-pruned';
const PRUNE_INTERVAL = DAY_MILLISECONDS;
const PRUNE_DELAY = 10_000;
const STALE_WHILE_REVALIDATE_RETENTION = WEEK_MILLISECONDS;

export interface CacheEntry<T = unknown> {
    value: T;
    updatedAt: Date;
    expiresAt?: Date;
}

export interface CacheSetOptions {
    maxAge?: number;
    expiresAt?: Date;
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
        const setOptions: CacheSetOptions = { maxAge: this.getRetention(maxAge, staleWhileRevalidate) };

        if (entry) {
            const stale = maxAge !== undefined && this.isStale(entry, maxAge);

            if (!stale) {
                return entry.value;
            }

            if (staleWhileRevalidate) {
                if (refresh) {
                    this.refreshAndStore(key, refresh, setOptions).catch((error) =>
                        Errors.reportDevelopmentError(error, `Could not refresh '${key}' in cache`),
                    );
                }

                return entry.value;
            }
        }

        if (!refresh) {
            return undefined;
        }

        return this.refreshAndStore(key, refresh, setOptions);
    }

    public isStale(entry: CacheEntry, maxAge: number): boolean {
        return Date.now() - entry.updatedAt.getTime() >= maxAge;
    }

    public async getEntry<T>(key: string): Promise<CacheEntry<T> | undefined> {
        return (await this.getStorage().get(key)) as CacheEntry<T> | undefined;
    }

    public async set(key: string, value: unknown, options: CacheSetOptions = {}): Promise<void> {
        const rawValue = withoutProxies(value);
        const updatedAt = new Date();
        const expiresAt =
            options.expiresAt ??
            (options.maxAge !== undefined ? new Date(updatedAt.getTime() + options.maxAge) : undefined);
        const entry: CacheEntry = expiresAt
            ? { value: rawValue, updatedAt, expiresAt }
            : { value: rawValue, updatedAt };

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

    public async prune(): Promise<void> {
        const now = Date.now();
        const expiredKeys = (await this.getStorage().entries())
            .filter(([key, entry]) => key !== PRUNED_KEY && entry.expiresAt && entry.expiresAt.getTime() <= now)
            .map(([key]) => key);

        await Promise.all(expiredKeys.map((key) => this.delete(key)));
        await Events.emit('prune-cache');

        await this.getStorage().set(PRUNED_KEY, {
            value: true,
            updatedAt: new Date(now),
            expiresAt: new Date(now + PRUNE_INTERVAL),
        });
    }

    public async pruneIfNeeded(): Promise<boolean> {
        const lastPrune = await this.getEntry(PRUNED_KEY);

        if (lastPrune?.expiresAt && lastPrune.expiresAt.getTime() > Date.now()) {
            return false;
        }

        await this.prune();

        return true;
    }

    protected override async boot(): Promise<void> {
        Events.on('purge-storage', () => this.clearStorage());
        Events.once('application-mounted', () => this.schedulePrune());
    }

    private schedulePrune(): void {
        const prune = () =>
            this.pruneIfNeeded().catch((error) => Errors.reportDevelopmentError(error, 'Could not prune cache'));

        setTimeout(
            () => (typeof requestIdleCallback === 'undefined' ? prune() : requestIdleCallback(() => prune())),
            PRUNE_DELAY,
        );
    }

    private getRetention(maxAge: number | undefined, staleWhileRevalidate: boolean): number | undefined {
        if (maxAge === undefined || !staleWhileRevalidate) {
            return maxAge;
        }

        return maxAge + STALE_WHILE_REVALIDATE_RETENTION;
    }

    private async refreshAndStore<T>(
        key: string,
        refresh: () => T | Promise<T>,
        setOptions: CacheSetOptions,
    ): Promise<T> {
        const pending = this.pendingRefreshes.get(key) as PromisedValue<T> | undefined;

        if (pending) {
            return pending;
        }

        const promisedValue = new PromisedValue<T>();

        this.pendingRefreshes.set(key, promisedValue);

        try {
            const value = await refresh();

            if (this.pendingRefreshes.get(key) === promisedValue) {
                await this.set(key, value, setOptions);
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
        'prune-cache': void;
    }
}
