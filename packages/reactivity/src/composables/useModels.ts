import { computedModels } from '@aerogel/reactivity/composables/computedModels';
import { untracked } from '@aerogel/reactivity/internals/reactivity';
import { getTrackedModelsData } from '@aerogel/reactivity/internals/tracking';
import { arrayEquals } from '@noeldemartin/utils';
import type { Model, ModelConstructor, ModelWithUrl } from 'soukai-bis';
import { computed, getCurrentScope, onScopeDispose, ref, toValue, watch } from 'vue';
import type { ComputedRef, MaybeRefOrGetter } from 'vue';

function createResult<T extends Model>(result: Omit<UseModelsResult<T>, 'loaded' | 'state'>): UseModelsResult<T> {
    const { models, status, error } = result;

    return {
        ...result,
        loaded: computed(() => status.value === 'success'),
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
    };
}

function useModelsWithUrls<T extends Model>(
    modelClass: ModelConstructor<T>,
    only: MaybeRefOrGetter<string[]>,
    options: { includeSoftDeleted?: boolean; depth?: number },
): UseModelsResult<T> {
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

    return createResult({
        status,
        models: computedModels(
            modelClass,
            () => {
                const urls = new Set(toValue(only));

                return modelData.modelsWithUrls.value.filter((model) => urls.has(model.url));
            },
            { includeSoftDeleted: options.includeSoftDeleted },
        ),
        loading: computed(() => reading.value && status.value !== 'success'),
        refreshing: computed(() => reading.value || modelData.loading.value),
        error,
        refresh: () => pendingRead ?? untracked(() => reader.read()),
    });
}

export type UseModelsState<T extends Model> =
    | { status: 'pending' }
    | { status: 'success'; models: ModelWithUrl<T>[] }
    | { status: 'error'; error: unknown };

export type UseModelsStatus = UseModelsState<Model>['status'];

export interface UseModelsResult<T extends Model> {
    models: ComputedRef<ModelWithUrl<T>[]>;
    state: ComputedRef<UseModelsState<T>>;
    status: ComputedRef<UseModelsStatus>;
    loading: ComputedRef<boolean>;
    refreshing: ComputedRef<boolean>;
    loaded: ComputedRef<boolean>;
    error: ComputedRef<unknown>;
    refresh(): Promise<void>;
}

export function useModels<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: { includeSoftDeleted?: boolean; depth?: number; only?: MaybeRefOrGetter<string[]> } = {},
): UseModelsResult<T> {
    const { only, depth, includeSoftDeleted } = options;

    if (only !== undefined) {
        return useModelsWithUrls(modelClass, only, { depth, includeSoftDeleted });
    }

    const modelData = getTrackedModelsData<T>(modelClass, { load: true, depth });
    const collectionModels = computedModels(modelClass, () => modelData.modelsArray.value, { includeSoftDeleted });
    const status = computed(() => modelData.state.value.status);

    return createResult({
        status,
        models: computed(() => (status.value === 'error' ? [] : collectionModels.value)),
        error: computed(() => (modelData.state.value.status === 'error' ? modelData.state.value.error : null)),
        loading: computed(() => modelData.loading.value && status.value !== 'success'),
        refreshing: modelData.loading,
        refresh: () => modelData.refreshInBackground(),
    });
}
