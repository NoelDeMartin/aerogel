import {
    getTrackedModelsData,
    getTrackedModelsMap,
    watchTrackedModelsCleared,
} from '@aerogel/reactivity/internals/tracking';
import type { Model, ModelConstructor, ModelWithUrl } from 'soukai-bis';

export { clearTrackedModels, resetReactiveState } from '@aerogel/reactivity/internals/tracking';

export interface TrackOptions {
    depth?: number;
}

export function getTrackedModels<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: { includeSoftDeleted?: boolean } = {},
): ModelWithUrl<T>[] {
    const models = (getTrackedModelsMap().get(modelClass)?.modelsArray.value as ModelWithUrl<T>[]) ?? [];

    if (options.includeSoftDeleted) {
        return models;
    }

    return models.filter((model) => !model.isSoftDeleted());
}

export function getTrackedSingletonModel<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: { includeSoftDeleted?: boolean } = {},
): ModelWithUrl<T> | null {
    return getTrackedModels(modelClass, options)[0] ?? null;
}

export async function loadTrackedSingletonModel<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: { includeSoftDeleted?: boolean } = {},
): Promise<ModelWithUrl<T> | null> {
    await loadTrackedModels(modelClass);

    return getTrackedSingletonModel(modelClass, options);
}

export async function refreshTrackedModels(modelClass: ModelConstructor): Promise<void> {
    const modelData = getTrackedModelsMap().get(modelClass);

    if (!modelData) {
        return;
    }

    await Promise.all([
        modelData.isRequested() && modelData.refresh(),
        ...Array.from(modelData.urlsReaders, (reader) => reader.read()),
    ]);
}

export async function findTrackedModel<T extends Model>(
    modelClass: ModelConstructor<T>,
    url: string,
): Promise<ModelWithUrl<T> | null> {
    const modelData = getTrackedModelsData<T>(modelClass);
    const findInstance = () => modelData.getModel(url);
    const trackedModel = findInstance();

    if (trackedModel) {
        return trackedModel;
    }

    const wereCleared = watchTrackedModelsCleared();
    const model = await modelClass.find(url, { includeSoftDeleted: true });

    if (!model || modelData.loaded.value || wereCleared()) {
        return model;
    }

    modelData.modelsMap.add(model);

    return findInstance() ?? model;
}

export async function loadTrackedModels(modelClass: ModelConstructor): Promise<void> {
    await getTrackedModelsData(modelClass).load();
}

export function trackModels(modelClass: ModelConstructor, options: TrackOptions = {}): void {
    getTrackedModelsData(modelClass, { depth: options.depth });
}

declare module 'soukai-bis' {
    export interface SyncModelDeclarationOptions {
        depth?: number;
    }
}
