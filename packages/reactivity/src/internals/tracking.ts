import { config } from '@aerogel/reactivity/internals/config';
import { resetLocalChanges } from '@aerogel/reactivity/internals/local-changes';
import { resetSyncSession } from '@aerogel/reactivity/internals/sync';
import type { ModelsWorker } from '@aerogel/reactivity/lib/config';
import { Semaphore, arrayUnique, isDevelopment, isInstanceOf, isTruthy, throttle, urlRoute } from '@noeldemartin/utils';
import { reactiveMap } from '@noeldemartin/utils/vue';
import type { ReactiveMap } from '@noeldemartin/utils/vue';
import { DocumentNotFound, IndexedDBEngine, Sync, getEngine } from 'soukai-bis';
import type { LoadAllOptions, Model, ModelConstructor, ModelInstanceEvent, ModelWithUrl } from 'soukai-bis';
import { computed, ref, toRaw } from 'vue';
import type { ComputedRef, Ref } from 'vue';

interface TrackedModelData<T extends Model = Model> {
    depth?: number;
    modelsMap: ReactiveMap<ModelWithUrl<T>, string>;
    modelsArray: ComputedRef<ModelWithUrl<T>[]>;
    loading: Ref<boolean>;
    loaded: Ref<boolean>;
    load(urls?: string[]): Promise<void>;
    refresh(): Promise<void>;
}

type TrackedModelOptions = {
    load?: boolean;
    depth?: number;
};

let trackedModels: WeakMap<ModelConstructor, TrackedModelData> = new WeakMap();
let modelsWorker: ModelsWorker | null = null;
let stopListeningSync: (() => void) | null = null;
const clearListeners = new Set<() => void>();

const WORKER_THRESHOLD = 100;
const RELATIONS_RESTORE_CONCURRENCY = 10;
const MODEL_CHANGE_EVENTS: ModelInstanceEvent[] = ['created', 'updated', 'deleted', 'modified', 'relation-loaded'];

async function countDocuments(engine: IndexedDBEngine, containerUrl: string, depth?: number): Promise<number> {
    try {
        return await engine.countDocuments({ containerUrl, depth });
    } catch (error) {
        if (!isInstanceOf(error, DocumentNotFound)) {
            throw error;
        }

        return 0;
    }
}

async function shouldLoadModelsInWorker(containerUrls: string[], options: { depth?: number }): Promise<boolean> {
    const engine = getEngine();

    if (typeof Worker === 'undefined' || !isInstanceOf(engine, IndexedDBEngine)) {
        return false;
    }

    const documentsCounts = await Promise.all(
        containerUrls.map((containerUrl) => countDocuments(engine, containerUrl, options.depth)),
    );

    return documentsCounts.reduce((total, count) => total + count, 0) >= WORKER_THRESHOLD;
}

async function loadModelsByContainer<T extends Model>(
    modelClass: ModelConstructor<T>,
    containerUrls: string[],
    options: LoadAllOptions,
): Promise<ModelWithUrl<T>[]> {
    const containerModels = await Promise.all(
        containerUrls.map((containerUrl) => modelClass.all({ ...options, from: containerUrl })),
    );

    return uniqueModels(containerModels.flat());
}

async function loadModelsByUrl<T extends Model>(
    modelClass: ModelConstructor<T>,
    modelUrls: string[],
    options: LoadAllOptions,
): Promise<ModelWithUrl<T>[]> {
    const models = await Promise.all(
        modelUrls.map(async (modelUrl) => {
            try {
                return await modelClass.find(modelUrl, { includeSoftDeleted: true });
            } catch (error) {
                await options.onDocumentError?.(error, urlRoute(modelUrl));

                return null;
            }
        }),
    );

    return models.filter(isTruthy);
}

function uniqueModels<T extends Model>(models: ModelWithUrl<T>[]): ModelWithUrl<T>[] {
    return Array.from(new Map(models.map((model) => [model.url, model])).values());
}

function createLoadOptions<T extends Model>(modelClass: ModelConstructor<T>, depth?: number): LoadAllOptions {
    return {
        depth,
        includeSoftDeleted: true,
        async onDocumentError(error, documentUrl) {
            await config.reportError(
                new Error(`Failed loading ${modelClass.modelName} from ${documentUrl}`, { cause: error }),
            );
        },
    };
}

async function fetchModels<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: { depth?: number; onChunk(models: ModelWithUrl<T>[]): unknown },
): Promise<ModelWithUrl<T>[]> {
    const loadOptions = createLoadOptions(modelClass, options.depth);
    const urls = getTrackedUrls(modelClass);
    const containerUrls = urls.filter((url) => url.endsWith('/'));
    const modelUrls = urls.filter((url) => !url.endsWith('/'));
    const createWorker = config.createModelsWorker;

    if (!createWorker || !(await shouldLoadModelsInWorker(containerUrls, options))) {
        const [urlModels, containerModels] = await Promise.all([
            loadModelsByUrl(modelClass, modelUrls, loadOptions),
            loadModelsByContainer(modelClass, containerUrls, loadOptions),
        ]);

        return uniqueModels([...urlModels, ...containerModels]);
    }

    const worker = (modelsWorker ??= createWorker());
    const urlModels = await loadModelsByUrl(modelClass, modelUrls, loadOptions);

    try {
        const loadedModels: ModelWithUrl<T>[] = [...urlModels];

        for (const containerUrl of containerUrls) {
            for await (const chunkModels of worker.loadModels(modelClass, { ...loadOptions, containerUrl })) {
                loadedModels.push(...chunkModels);
                options.onChunk(uniqueModels(loadedModels));
            }
        }

        return uniqueModels(loadedModels);
    } catch (error) {
        if (worker.terminated) {
            throw error;
        }

        if (isDevelopment()) {
            await config.reportError(
                new Error(`Failed loading ${modelClass.modelName} models, retrying without the models worker`, {
                    cause: error,
                }),
            );
        }

        return uniqueModels([...urlModels, ...(await loadModelsByContainer(modelClass, containerUrls, loadOptions))]);
    }
}

async function refreshRegisteredModels(): Promise<void> {
    for (const { model, registration } of Sync.models) {
        const data = trackedModels.get(model);

        if (!registration || !data || (!data.loaded.value && !data.loading.value)) {
            continue;
        }

        await data.refresh();
    }
}

export function listenSync(): void {
    if (stopListeningSync) {
        return;
    }

    stopListeningSync = Sync.listeners.add({ onSyncCompleted: () => refreshRegisteredModels() });
}

function initializedTrackedModelsData<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: TrackedModelOptions = {},
): TrackedModelData<T> {
    let pendingRefresh: Promise<void> | null = null;
    const pendingUrls = new Map<string, Promise<void>>();
    const refreshesChanges = new Set<Map<string, ModelWithUrl<T> | null>>();
    const modelsMap = reactiveMap<ModelWithUrl<T>, string>(undefined, { key: (model) => model.url });
    const modelsArray = computed(() => modelsMap.values());
    const loading = ref(false);
    const loaded = ref(false);
    const data: TrackedModelData<T> = {
        depth: options.depth,
        modelsMap,
        modelsArray,
        loading,
        loaded,
        async load(urls?: string[]) {
            if (loaded.value) {
                return;
            }

            if (urls) {
                await performLoadUrls(urls);

                return;
            }

            await (pendingRefresh ?? data.refresh());
        },
        refresh() {
            const refresh = performRefresh().finally(() => pendingRefresh === refresh && (pendingRefresh = null));

            return (pendingRefresh = refresh);
        },
    };

    async function performLoadUrls(urls: string[]): Promise<void> {
        const pendingUrlPromises: Promise<void>[] = [];
        const missingUrls: string[] = [];

        for (const url of arrayUnique(urls)) {
            if (modelsMap.get(url)) {
                continue;
            }

            const pendingUrlPromise = pendingUrls.get(url);

            if (pendingUrlPromise) {
                pendingUrlPromises.push(pendingUrlPromise);
                continue;
            }

            missingUrls.push(url);
        }

        if (missingUrls.length > 0) {
            const loadOptions = createLoadOptions(modelClass, data.depth);
            const fetchPromise = loadModelsByUrl(modelClass, missingUrls, loadOptions)
                .then((models) => mergeTrackedInstances(models))
                .finally(() => {
                    for (const url of missingUrls) {
                        if (pendingUrls.get(url) !== fetchPromise) {
                            continue;
                        }

                        pendingUrls.delete(url);
                    }
                });

            for (const url of missingUrls) {
                pendingUrls.set(url, fetchPromise);
            }

            pendingUrlPromises.push(fetchPromise);
        }

        await Promise.all(pendingUrlPromises);
    }

    async function performRefresh(): Promise<void> {
        const changes = new Map<string, ModelWithUrl<T> | null>();

        loading.value = true;
        refreshesChanges.add(changes);

        try {
            const models = await fetchModels(modelClass, {
                depth: data.depth,
                onChunk: throttle(
                    (chunkModels) =>
                        loaded.value ||
                        modelsMap.reset(withUnloadedTrackedInstances(withTrackedInstances(chunkModels))),
                ),
            });

            const refreshedModels = loaded.value ? models : withTrackedInstances(models);

            await restoreLoadedRelations(refreshedModels, changes);

            modelsMap.reset(withChanges(refreshedModels, changes));
            loaded.value = true;
        } finally {
            loading.value = false;
            refreshesChanges.delete(changes);
        }
    }

    function withChanges(models: ModelWithUrl<T>[], changes: Map<string, ModelWithUrl<T> | null>): ModelWithUrl<T>[] {
        const modelsByUrl = new Map(models.map((model) => [model.url, model]));

        for (const [url, model] of changes) {
            if (model) {
                modelsByUrl.set(url, model);
            } else {
                modelsByUrl.delete(url);
            }
        }

        return Array.from(modelsByUrl.values());
    }

    function replaceModel(model: T): void {
        if (!model.hasUrl()) {
            return;
        }

        const rawModel = toRaw(model);

        modelsMap.add(rawModel);
        refreshesChanges.forEach((changes) => changes.set(rawModel.url, rawModel));
    }

    function removeModel(model: T): void {
        if (!model.hasUrl()) {
            return;
        }

        const rawModel = toRaw(model);

        modelsMap.delete(rawModel);
        refreshesChanges.forEach((changes) => changes.set(rawModel.url, null));
    }

    function mergeTrackedInstances(models: ModelWithUrl<T>[]): void {
        for (const model of models) {
            const trackedInstance = modelsMap.get(model.url);

            if (trackedInstance && !isNewerModel(model, trackedInstance)) {
                continue;
            }

            modelsMap.replace(model);
        }
    }

    async function restoreLoadedRelations(
        models: ModelWithUrl<T>[],
        changes: Map<string, ModelWithUrl<T> | null>,
    ): Promise<void> {
        const semaphore = new Semaphore(RELATIONS_RESTORE_CONCURRENCY);

        await Promise.all(
            models.map(async (model) => {
                if (changes.has(model.url)) {
                    return;
                }

                const trackedInstance = modelsMap.get(model.url);

                if (!trackedInstance || trackedInstance === model) {
                    return;
                }

                try {
                    await semaphore.run(() => copyLoadedRelations(trackedInstance, model));
                } catch (error) {
                    await config.reportError(error);
                }
            }),
        );
    }

    function withTrackedInstances(models: ModelWithUrl<T>[]): ModelWithUrl<T>[] {
        return models.map((model) => {
            const trackedInstance = modelsMap.get(model.url);

            return trackedInstance && !isNewerModel(model, trackedInstance) ? trackedInstance : model;
        });
    }

    function withUnloadedTrackedInstances(loadedModels: ModelWithUrl<T>[]): ModelWithUrl<T>[] {
        const loadedUrls = new Set(loadedModels.map((model) => model.url));

        return loadedModels.concat(modelsMap.values().filter((model) => !loadedUrls.has(model.url)));
    }

    trackedModels.set(modelClass, data);
    modelClass.on('created', ({ model }) => replaceModel(model));
    modelClass.on('deleted', ({ model }) => removeModel(model));
    modelClass.on('updated', ({ model }) => replaceModel(model));
    onTrackedModelsCleared(() => {
        loaded.value = false;
        modelsMap.clear();
    });

    return data;
}

async function copyLoadedRelations(source: Model, target: Model, path: Set<Model> = new Set()): Promise<void> {
    const rawSource = toRaw(source);

    if (path.has(rawSource)) {
        return;
    }

    const currentPath = new Set(path).add(rawSource);

    for (const relationName of Object.keys(source.static().getRelations())) {
        if (!source.isRelationLoaded(relationName)) {
            continue;
        }

        if (!target.isRelationLoaded(relationName)) {
            await target.loadRelation(relationName);
        }

        const sourceModels = source.getRelation(relationName).getLoadedModels();

        for (const targetModel of target.getRelation(relationName).getLoadedModels()) {
            const sourceModel = sourceModels.find((model) => model.url && model.url === targetModel.url);

            if (sourceModel) {
                await copyLoadedRelations(sourceModel, targetModel, currentPath);
            }
        }
    }
}

function isNewerModel(model: Model, otherModel: Model): boolean {
    return (model.updatedAt?.getTime() ?? 0) > (otherModel.updatedAt?.getTime() ?? 0);
}

export function listenToModelChanges(modelClass: ModelConstructor, listener: () => void): Array<() => void> {
    return MODEL_CHANGE_EVENTS.map((event) => modelClass.on(event, listener));
}

export function getTrackedModelsMap(): WeakMap<ModelConstructor, TrackedModelData> {
    return trackedModels;
}

export function getTrackedUrls(modelClass: ModelConstructor): string[] {
    return Sync.getDiscoveryUrls(modelClass);
}

export function onTrackedModelsCleared(listener: () => void): () => void {
    clearListeners.add(listener);

    return () => clearListeners.delete(listener);
}

export function clearTrackedModels(): void {
    clearListeners.forEach((listener) => listener());
}

export function resetReactiveState(): void {
    trackedModels = new WeakMap();

    modelsWorker?.terminate();
    modelsWorker = null;

    stopListeningSync?.();
    stopListeningSync = null;

    clearListeners.clear();
    resetLocalChanges();
    resetSyncSession();
}

export function getTrackedModelsData<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: TrackedModelOptions = {},
): TrackedModelData<T> {
    const data =
        (trackedModels.get(modelClass) as TrackedModelData<T>) ?? initializedTrackedModelsData<T>(modelClass, options);

    if (options.depth !== undefined && data.depth !== options.depth) {
        throw new Error('Model collection is already being tracked with a different depth');
    }

    if (options.load) {
        data.load().catch((error) => config.reportError(error));
    }

    return data;
}
