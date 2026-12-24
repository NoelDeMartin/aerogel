import { config } from '@aerogel/reactivity/internals/config';
import { reportDevelopmentError } from '@aerogel/reactivity/internals/errors';
import { getTrackedModelsMap, onTrackedModelsCleared } from '@aerogel/reactivity/internals/tracking';
import type { ReactivityCache } from '@aerogel/reactivity/lib/config';
import { reactiveModel } from '@aerogel/reactivity/lib/models';
import { arrayEquals, debounce, fail, isArray, isInstanceOf, isPlainObject } from '@noeldemartin/utils';
import { Model, hydrateModel } from 'soukai-bis';
import type { SerializedModel } from 'soukai-bis';
import { getCurrentScope, onScopeDispose, shallowRef, toRaw, watch } from 'vue';
import type { Ref } from 'vue';

const SERIALIZED_MODEL_KEY = '@model';

function isSerializedModelReference(value: unknown): value is { [SERIALIZED_MODEL_KEY]: SerializedModel } {
    return isPlainObject(value) && SERIALIZED_MODEL_KEY in value;
}

function isModel(value: unknown): value is Model {
    return isInstanceOf(value, Model);
}

function mapNestedValues<TLeaf>(
    value: unknown,
    isLeaf: (value: unknown) => value is TLeaf,
    callback: (leaf: TLeaf) => unknown,
): unknown {
    const mapItem = (item: unknown) => mapNestedValues(item, isLeaf, callback);

    if (isLeaf(value)) {
        return callback(value);
    }

    if (isArray(value)) {
        return value.map(mapItem);
    }

    if (isPlainObject(value)) {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapItem(item)]));
    }

    return value;
}

function everyModel(value: unknown, predicate: (model: Model) => boolean): boolean {
    let matches = true;

    mapNestedValues(value, isModel, (model) => (matches &&= predicate(model)));

    return matches;
}

async function restoreCachedValue<T>(
    cache: ReactivityCache,
    key: string,
    isComplete: (model: Model) => boolean,
): Promise<{ value: T } | null> {
    try {
        const cached = await cache.get(key);

        if (cached === undefined) {
            return null;
        }

        const value = await hydrateCachedValue(cached, isComplete);

        return everyModel(value, isComplete) ? { value: value as T } : null;
    } catch (error) {
        reportDevelopmentError(error, `Failed restoring cached value '${key}'`);

        return null;
    }
}

async function hydrateCachedModel(
    serializedModel: SerializedModel,
    isComplete: (model: Model) => boolean,
): Promise<Model> {
    const model = await hydrateModel(serializedModel);

    if (!model.hasUrl()) {
        return model;
    }

    const trackedModel = getTrackedModelsMap().get(model.static())?.getModel(model.url);

    return trackedModel && isComplete(trackedModel) ? trackedModel : model;
}

async function hydrateCachedValue(value: unknown, isComplete: (model: Model) => boolean): Promise<unknown> {
    const hydratingModels: Promise<[object, Model]>[] = [];

    mapNestedValues(value, isSerializedModelReference, (reference) =>
        hydratingModels.push(
            hydrateCachedModel(reference[SERIALIZED_MODEL_KEY], isComplete).then((model) => [reference, model]),
        ),
    );

    const models = new Map(await Promise.all(hydratingModels));

    return mapNestedValues(value, isSerializedModelReference, (reference) => models.get(reference));
}

function serializeCachedValue(value: unknown): unknown {
    return mapNestedValues(value, isModel, (model) => ({ [SERIALIZED_MODEL_KEY]: toRaw(model).serialize() }));
}

export interface CachedItemsOptions<TItem> {
    loaded: Ref<boolean>;
    result: Ref<{ items: TItem[] }>;
    includeSoftDeleted?: boolean;
    urls?: () => string[];
    isComplete: (model: Model) => boolean;
}

export function useCachedItems<TItem>(key: string, options: CachedItemsOptions<TItem>): Ref<TItem[] | null> {
    let cleared = false;
    const cache = config.modelsCache ?? fail<ReactivityCache>('Models cache is missing');
    const cachedItems = shallowRef<TItem[] | null>(null);

    const saveItems = debounce(async (items: TItem[]) => {
        try {
            await cache.set(key, serializeCachedValue(items));
        } catch (error) {
            reportDevelopmentError(error, `Failed caching value '${key}'`);
        }
    }, 500);

    const clearCachedItems = () => {
        cleared = true;
        saveItems.cancel();

        cachedItems.value = null;
    };

    if (!options.loaded.value) {
        void restoreCachedValue<TItem[]>(cache, key, options.isComplete).then((cached) => {
            if (cleared || !isArray(cached?.value)) {
                return;
            }

            const items = cached.value.filter(
                (item) => options.includeSoftDeleted || !isModel(item) || !item.isSoftDeleted(),
            );

            cachedItems.value ??= mapNestedValues(items, isModel, reactiveModel) as TItem[];
        });
    }

    const stopListeners = [
        onTrackedModelsCleared(clearCachedItems),
        cache.onCleared(clearCachedItems),
        cache.onDeleted((deletedKey) => deletedKey === key && clearCachedItems()),
    ];

    watch(
        [options.result, options.loaded],
        ([{ items }, loaded]) => {
            if (!loaded) {
                return;
            }

            cachedItems.value = items;

            saveItems(items);
        },
        { immediate: true },
    );

    watch(
        () => options.urls?.().slice(),
        (urls, previousUrls) => arrayEquals(urls ?? [], previousUrls ?? []) || clearCachedItems(),
        { flush: 'sync' },
    );

    getCurrentScope() &&
        onScopeDispose(() => {
            saveItems.cancel();
            stopListeners.forEach((stop) => stop());
        });

    return cachedItems;
}
