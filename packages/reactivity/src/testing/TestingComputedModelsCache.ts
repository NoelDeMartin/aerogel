import type { ComputedModelsCache } from '@aerogel/reactivity/lib';
import { IndexedDBMap, ListenersManager, facade } from '@noeldemartin/utils';

interface TestingComputedModelsCacheListener {
    onDeleted?(key: string): unknown;
    onCleared?(): unknown;
}

export class TestingComputedModelsCache implements ComputedModelsCache {
    private storage = new IndexedDBMap<unknown>('aerogel-reactivity-testing-cache');
    private listeners = new ListenersManager<TestingComputedModelsCacheListener>();

    async get<T>(key: string): Promise<T | undefined> {
        return (await this.storage.get(key)) as T | undefined;
    }

    async set(key: string, value: unknown): Promise<void> {
        await this.storage.set(key, value);
    }

    async delete(key: string): Promise<void> {
        await this.storage.delete(key);
        await this.listeners.emit('onDeleted', key);
    }

    async clear(): Promise<void> {
        await this.storage.clear();
        await this.listeners.emit('onCleared');
    }

    onDeleted(listener: (key: string) => unknown): () => void {
        return this.listeners.add({ onDeleted: listener });
    }

    onCleared(listener: () => unknown): () => void {
        return this.listeners.add({ onCleared: listener });
    }
}

export default facade(TestingComputedModelsCache);
