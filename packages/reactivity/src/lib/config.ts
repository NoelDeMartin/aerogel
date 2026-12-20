import { config } from '@aerogel/reactivity/internals/config';
import type { LoadAllOptions, Model, ModelConstructor, ModelWithUrl } from 'soukai-bis';

export interface ComputedModelsCache {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<unknown>;
    onDeleted(listener: (key: string) => unknown): () => void;
    onCleared(listener: () => unknown): () => void;
}

export interface ModelsWorker {
    readonly terminated: boolean;
    loadModels<T extends Model>(
        modelClass: ModelConstructor<T>,
        options: LoadAllOptions & { containerUrl: string; snapshots?: boolean },
    ): AsyncIterable<ModelWithUrl<T>[]>;
    terminate(): void;
}

export interface ReactivityConfig {
    reportError: (error: unknown) => unknown;
    computedModelsCache: ComputedModelsCache | null;
    createModelsWorker: (() => ModelsWorker) | null;
    indexedDBSnapshotsEnabled: boolean;
    syncRefreshInterval: number;
}

export function getReactivityConfig(): Readonly<ReactivityConfig> {
    return { ...config };
}

export function setReactivityConfig(options: Partial<ReactivityConfig>): void {
    Object.assign(config, Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)));
}
