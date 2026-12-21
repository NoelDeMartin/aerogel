import Events from '@aerogel/core/services/Events';
import Service from '@aerogel/core/services/Service';
import { appNamespace } from '@aerogel/core/utils/app';
import { MONTH_MILLISECONDS, facade, silenced } from '@noeldemartin/utils';

const CACHED_AT_HEADER = 'X-Aerogel-Cached-At';
const MAX_AGE = MONTH_MILLISECONDS;

export class NetworkCacheService extends Service {
    private cache?: Promise<Cache | null> = undefined;

    public async get(url: string): Promise<Response | null> {
        const cache = await this.open();

        if (!cache) {
            return null;
        }

        return (await silenced(cache.match(url))) ?? null;
    }

    public async store(url: string, response: Response): Promise<void> {
        const cache = await this.open();

        if (!cache) {
            return;
        }

        await silenced(async () => cache.put(url, this.withCachedAtHeader(response)))();
    }

    public async replace(url: string, response: Response): Promise<void> {
        const cache = await this.open();

        if (!cache) {
            return;
        }

        const keys = await silenced(cache.keys(url));

        if (!keys?.length) {
            return;
        }

        await silenced(async () => cache.put(url, this.withCachedAtHeader(response)))();
    }

    public async delete(url: string): Promise<void> {
        const cache = await this.open();

        if (!cache) {
            return;
        }

        await silenced(cache.delete(url));
    }

    public async prune(): Promise<void> {
        const cache = await this.open();
        const requests = cache && (await silenced(cache.keys()));

        if (!cache || !requests) {
            return;
        }

        const now = Date.now();

        await Promise.all(
            requests.map(async (request) => {
                const response = await silenced(cache.match(request));
                const cachedAt = Number(response?.headers.get(CACHED_AT_HEADER) ?? NaN);

                if (response && !isNaN(cachedAt) && now - cachedAt < MAX_AGE) {
                    return;
                }

                await silenced(cache.delete(request));
            }),
        );
    }

    public async clear(): Promise<void> {
        this.cache = undefined;

        if (typeof caches === 'undefined') {
            return;
        }

        await silenced(caches.delete(this.getCacheName()));
    }

    protected override async boot(): Promise<void> {
        Events.on('clear-cache', () => this.clear());
        Events.on('prune-cache', () => this.prune());
        Events.on('purge-storage', () => this.clear());
    }

    protected getCacheName(): string {
        return `${appNamespace()}-network-cache`;
    }

    protected async open(): Promise<Cache | null> {
        if (typeof caches === 'undefined') {
            return null;
        }

        return (this.cache ??= caches.open(this.getCacheName()).catch(() => null));
    }

    private withCachedAtHeader(response: Response): Response {
        const headers = new Headers(response.headers);

        headers.set(CACHED_AT_HEADER, Date.now().toString());

        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
}

export default facade(NetworkCacheService);
