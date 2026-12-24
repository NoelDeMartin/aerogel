import { useCachedItems } from '@aerogel/reactivity/internals/cached-value';
import type { LoadTree } from '@aerogel/reactivity/internals/DeclaredRelations';
import { createDocumentsError } from '@aerogel/reactivity/internals/failures';
import { createQuery } from '@aerogel/reactivity/internals/query';
import type { QuerySource } from '@aerogel/reactivity/internals/query';
import { untracked } from '@aerogel/reactivity/internals/reactivity';
import { getTrackedModelsData } from '@aerogel/reactivity/internals/tracking';
import type { LoadOptions, LoadedModel, SortableFieldName, StrictLoadOptions } from '@aerogel/reactivity/lib/models';
import { arrayEquals } from '@noeldemartin/utils';
import type { Model, ModelConstructor, ModelWithUrl } from 'soukai-bis';
import { computed, getCurrentScope, onScopeDispose, ref, toValue, watch } from 'vue';
import type { ComputedRef, MaybeRefOrGetter } from 'vue';

interface ModelsReader<T extends Model> {
    source: QuerySource<ModelWithUrl<T>>;
    status: ComputedRef<UseModelsStatus>;
    error: ComputedRef<unknown>;
    reading: ComputedRef<boolean>;
    refreshing: ComputedRef<boolean>;
    refresh(): Promise<void>;
}

function useCollectionReader<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: { depth?: number },
): ModelsReader<T> {
    const modelData = getTrackedModelsData<T>(modelClass, { load: true, depth: options.depth });
    const status = computed(() => modelData.state.value.status);

    return {
        source: {
            getModels: () => modelData.modelsMap.values(),
            isLoaded: () => status.value === 'success',
        },
        status,
        error: computed(() => (modelData.state.value.status === 'error' ? modelData.state.value.error : null)),
        reading: modelData.loading,
        refreshing: modelData.loading,
        refresh: () => modelData.refreshInBackground(),
    };
}

function useUrlsReader<T extends Model>(
    modelClass: ModelConstructor<T>,
    only: MaybeRefOrGetter<string[]>,
    options: { depth?: number },
): ModelsReader<T> {
    let pendingRead: Promise<void> | null = null;
    const reading = ref(false);
    const finished = ref(false);
    const modelData = getTrackedModelsData<T>(modelClass, { depth: options.depth });
    const error = computed<unknown>((previousError) => modelData.getUrlsError(toValue(only), previousError));
    const status = computed<UseModelsStatus>(() => {
        if (error.value !== null) {
            return 'error';
        }

        return finished.value ? 'success' : 'pending';
    });

    function read(readOptions: { force?: boolean; reset?: boolean } = {}): Promise<void> {
        const performedRead = modelData.loadUrls(toValue(only), { force: readOptions.force }).then(async () => {
            if (pendingRead !== performedRead) {
                await pendingRead;

                return;
            }

            stopReading(true);
        });

        pendingRead = performedRead;
        reading.value = true;

        if (readOptions.reset || error.value !== null) {
            finished.value = false;
        }

        return performedRead;
    }

    function stopReading(isFinished: boolean): void {
        pendingRead = null;
        finished.value = isFinished;
        reading.value = false;
    }

    function wasRequested(): boolean {
        return pendingRead !== null || finished.value;
    }

    const reader = {
        getUrls: () => (wasRequested() ? toValue(only) : []),
        clear: () => stopReading(false),
        read: (readOptions: { reset?: boolean } = {}) => read({ ...readOptions, force: true }),
    };

    modelData.urlsReaders.add(reader);

    watch(
        () => [...toValue(only)],
        (urls, previousUrls) => {
            if (previousUrls && arrayEquals(previousUrls, urls) && wasRequested()) {
                return;
            }

            if (urls.length === 0) {
                stopReading(true);

                return;
            }

            void read({ reset: modelData.getUnresolvedUrls(urls).some((url) => !modelData.getModel(url)) });
        },
        { immediate: true, flush: 'sync' },
    );

    getCurrentScope() && onScopeDispose(() => modelData.urlsReaders.delete(reader));

    const source: QuerySource<ModelWithUrl<T>> = {
        getModels: () =>
            Array.from(new Set(toValue(only)), (url) => modelData.getModel(url)).filter((model) => model !== undefined),
        isLoaded: () => status.value !== 'pending',
    };

    return {
        source,
        status,
        error,
        reading: computed(() => reading.value),
        refreshing: computed(() => reading.value || modelData.loading.value),
        refresh: () => pendingRead ?? untracked(() => reader.read()),
    };
}

export type UseModelsState<T extends Model, TItem = ModelWithUrl<T>> =
    | { status: 'pending' }
    | { status: 'success'; models: TItem[] }
    | { status: 'error'; error: unknown };

export type UseModelsStatus = UseModelsState<Model>['status'];

export interface UseModelsResult<T extends Model, TItem = ModelWithUrl<T>> {
    models: ComputedRef<TItem[]>;
    state: ComputedRef<UseModelsState<T, TItem>>;
    status: ComputedRef<UseModelsStatus>;
    loading: ComputedRef<boolean>;
    refreshing: ComputedRef<boolean>;
    loaded: ComputedRef<boolean>;
    stale: ComputedRef<boolean>;
    error: ComputedRef<unknown>;
    refresh(): Promise<void>;
}

export interface UseModelsOptions<T extends Model, TLoad = {}, TItem = ModelWithUrl<LoadedModel<T, TLoad>>> {
    includeSoftDeleted?: boolean;
    depth?: number;
    only?: MaybeRefOrGetter<string[]>;
    load?: TLoad & StrictLoadOptions<T, TLoad>;
    where?: (model: ModelWithUrl<LoadedModel<T, TLoad>>) => boolean;
    orderBy?: SortableFieldName<T> | ((model: ModelWithUrl<LoadedModel<T, TLoad>>) => unknown);
    direction?: 'asc' | 'desc';
    limit?: MaybeRefOrGetter<number | undefined>;
    map?: (model: ModelWithUrl<LoadedModel<T, TLoad>>) => TItem;
    cacheKey?: string;
}

export function useModels<
    T extends Model,
    const TLoad extends LoadOptions<T> = {},
    TItem = ModelWithUrl<LoadedModel<T, TLoad>>,
>(
    modelClass: ModelConstructor<T>,
    options: UseModelsOptions<T, TLoad, TItem> = {},
): UseModelsResult<LoadedModel<T, TLoad>, TItem> {
    type TModel = ModelWithUrl<T>;

    const { only, depth, includeSoftDeleted, load, orderBy, limit, cacheKey } = options;
    const reader =
        only === undefined ? useCollectionReader(modelClass, { depth }) : useUrlsReader(modelClass, only, { depth });
    const query = createQuery<TModel, TItem>({
        modelClass: modelClass as unknown as ModelConstructor<TModel>,
        source: reader.source,
        includeSoftDeleted,
        load: load as LoadTree | undefined,
        where: options.where as ((model: TModel) => boolean) | undefined,
        orderBy: (typeof orderBy === 'string' ? (model: TModel) => model[orderBy as keyof TModel] : orderBy) as
            | ((model: TModel) => unknown)
            | undefined,
        direction: options.direction,
        limit: () => toValue(limit),
        map: options.map as ((model: TModel) => TItem) | undefined,
    });
    const error = computed<unknown>((previousError) => {
        if (reader.error.value !== null || !load) {
            return reader.error.value;
        }

        const { errors } = query.result.value;

        if (errors.length === 0) {
            return null;
        }

        const previousErrors = previousError instanceof AggregateError ? previousError.errors : [previousError];

        return arrayEquals(previousErrors, errors) ? previousError : createDocumentsError(modelClass, errors);
    });
    const status = computed<UseModelsStatus>(() => {
        if (reader.status.value !== 'success') {
            return reader.status.value;
        }

        if (load && !query.result.value.loaded) {
            return 'pending';
        }

        return error.value !== null ? 'error' : 'success';
    });
    const loaded = computed(() => status.value === 'success');
    const cachedItems =
        cacheKey === undefined
            ? null
            : useCachedItems(cacheKey, {
                  loaded,
                  result: query.result,
                  includeSoftDeleted,
                  urls: only === undefined ? undefined : () => toValue(only),
                  isComplete: (model) => query.hasDeclaredRelations(model),
              });
    const loadingRelations = computed(() => !!load && reader.status.value === 'success' && query.result.value.loading);
    const stale = computed(() => status.value === 'pending' && !!cachedItems?.value);
    const models = computed(() => {
        if (stale.value && cachedItems?.value) {
            return cachedItems.value;
        }

        return only === undefined && reader.status.value === 'error' ? [] : query.items.value;
    });

    return {
        models,
        status,
        loaded,
        stale,
        error,
        state: computed(() => {
            switch (status.value) {
                case 'pending':
                    return { status: 'pending' };
                case 'success':
                    return { status: 'success', models: models.value };
                case 'error':
                    return { status: 'error', error: error.value };
            }
        }),
        loading: computed(() => status.value !== 'success' && (reader.reading.value || loadingRelations.value)),
        refreshing: computed(() => reader.refreshing.value || (!!load && query.result.value.loading)),
        async refresh() {
            query.retry();

            await reader.refresh();
            await query.waitRelations();
        },
    };
}
