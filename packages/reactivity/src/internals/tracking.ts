import { config } from '@aerogel/reactivity/internals/config';
import { reportDevelopmentError } from '@aerogel/reactivity/internals/errors';
import { resetLocalChanges } from '@aerogel/reactivity/internals/local-changes';
import { resetSyncSession } from '@aerogel/reactivity/internals/sync';
import type { ModelsWorker } from '@aerogel/reactivity/lib/config';
import { Semaphore, arrayUnique, isDevelopment, isInstanceOf, isTruthy, throttle, urlRoute } from '@noeldemartin/utils';
import { reactiveMap } from '@noeldemartin/utils/vue';
import type { ReactiveMap } from '@noeldemartin/utils/vue';
import { DocumentNotFoundError, IndexedDBEngine, Sync, getEngine, getModelSnapshotKey } from 'soukai-bis';
import type {
    LoadAllOptions,
    Model,
    ModelConstructor,
    ModelInstanceEvent,
    ModelWithUrl,
    SerializedModel,
} from 'soukai-bis';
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

type SnapshotDocument = Parameters<IndexedDBEngine['writeSnapshots']>[1][number]['document'];

let trackedModels: WeakMap<ModelConstructor, TrackedModelData> = new WeakMap();
let modelsWorker: ModelsWorker | null = null;
let stopListeningSync: (() => void) | null = null;
let snapshotsCleared = false;
const clearListeners = new Set<() => void>();

const WORKER_THRESHOLD = 100;
const RELATIONS_RESTORE_CONCURRENCY = 10;
const MODEL_CHANGE_EVENTS: ModelInstanceEvent[] = ['created', 'updated', 'deleted', 'modified', 'relation-loaded'];

async function countDocuments(engine: IndexedDBEngine, containerUrl: string, depth?: number): Promise<number> {
    try {
        return await engine.countDocuments({ containerUrl, depth });
    } catch (error) {
        if (!isInstanceOf(error, DocumentNotFoundError)) {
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

async function readModelSnapshots(
    engine: IndexedDBEngine,
    modelClass: ModelConstructor,
    containerUrls: string[],
    depth?: number,
): Promise<{ snapshots: Record<string, SerializedModel[]>; missingDocumentUrls: string[] }> {
    const results = await Promise.all(
        containerUrls.map((containerUrl) =>
            engine.readSnapshots(getModelSnapshotKey(modelClass), containerUrl, { depth }),
        ),
    );

    return {
        snapshots: Object.assign({}, ...results.map(({ snapshots }) => snapshots)),
        missingDocumentUrls: arrayUnique(results.flatMap(({ missingDocumentUrls }) => missingDocumentUrls)),
    };
}

function writeSnapshotsInBackground(
    engine: IndexedDBEngine,
    modelClass: ModelConstructor,
    documentsModels: { document: SnapshotDocument; models: Model[] }[],
): void {
    if (documentsModels.length === 0) {
        return;
    }

    engine
        .writeSnapshots(
            getModelSnapshotKey(modelClass),
            documentsModels.map(({ document, models }) => ({
                document,
                data: models.map((model) => model.serialize({ documentSnapshot: true })),
            })),
        )
        .catch((error) => reportDevelopmentError(error, `Failed writing ${modelClass.modelName} snapshots`));
}

async function clearUnusedSnapshots(engine: IndexedDBEngine): Promise<void> {
    if (snapshotsCleared) {
        return;
    }

    snapshotsCleared = true;

    try {
        await engine.clearSnapshots();
    } catch (error) {
        snapshotsCleared = false;

        reportDevelopmentError(error, 'Failed clearing snapshots');
    }
}

async function loadModelsFromDocuments<T extends Model>(
    engine: IndexedDBEngine,
    modelClass: ModelConstructor<T>,
    documentUrls: string[],
    options: LoadAllOptions,
): Promise<ModelWithUrl<T>[]> {
    if (documentUrls.length === 0) {
        return [];
    }

    const documentsModels = await Promise.all(
        documentUrls.map(async (documentUrl) => {
            try {
                const document = await engine.readDocument(documentUrl);
                const models = await modelClass
                    .fromDocument(document)
                    .all({ includeSoftDeleted: options.includeSoftDeleted });

                await Promise.all(models.map((model) => model.loadComputedAttributes()));

                return { document, models };
            } catch (error) {
                await options.onDocumentError?.(error, documentUrl);

                return null;
            }
        }),
    ).then((results) => results.filter(isTruthy));

    writeSnapshotsInBackground(engine, modelClass, documentsModels);

    return documentsModels.flatMap(({ models }) => models);
}

async function hydrateSnapshots<T extends Model>(
    modelClass: ModelConstructor<T>,
    snapshots: Record<string, SerializedModel[]>,
): Promise<{ models: ModelWithUrl<T>[]; failedDocumentUrls: string[] }> {
    const failedDocumentUrls: string[] = [];
    const documentsModels = await Promise.all(
        Object.entries(snapshots).map(async ([documentUrl, documentSnapshots]) => {
            try {
                return await Promise.all(documentSnapshots.map((snapshot) => modelClass.hydrate(snapshot)));
            } catch (error) {
                reportDevelopmentError(error, `Failed hydrating ${modelClass.modelName} snapshot from ${documentUrl}`);
                failedDocumentUrls.push(documentUrl);

                return [];
            }
        }),
    );

    return {
        models: documentsModels.flat().filter((model) => model.hasUrl()),
        failedDocumentUrls,
    };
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

async function tryFetchModelsFromSnapshots<T extends Model>(
    engine: IndexedDBEngine,
    modelClass: ModelConstructor<T>,
    containerUrls: string[],
    modelUrls: string[],
    loadOptions: LoadAllOptions,
): Promise<{ models?: ModelWithUrl<T>[]; loadInWorker?: boolean }> {
    if (!config.indexedDBSnapshotsEnabled) {
        await clearUnusedSnapshots(engine);

        return {};
    }

    snapshotsCleared = false;

    const { snapshots, missingDocumentUrls } = await readModelSnapshots(
        engine,
        modelClass,
        containerUrls,
        loadOptions.depth,
    );

    if (config.createModelsWorker && typeof Worker !== 'undefined' && missingDocumentUrls.length >= WORKER_THRESHOLD) {
        return { loadInWorker: true };
    }

    const [urlModels, hydratedSnapshots, documentModels] = await Promise.all([
        loadModelsByUrl(modelClass, modelUrls, loadOptions),
        hydrateSnapshots(modelClass, snapshots),
        loadModelsFromDocuments(engine, modelClass, missingDocumentUrls, loadOptions),
    ]);
    const recoveredModels = await loadModelsFromDocuments(
        engine,
        modelClass,
        hydratedSnapshots.failedDocumentUrls,
        loadOptions,
    );

    return { models: uniqueModels([...urlModels, ...hydratedSnapshots.models, ...documentModels, ...recoveredModels]) };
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
    const engine = getEngine();
    const snapshotsResult = isInstanceOf(engine, IndexedDBEngine)
        ? await tryFetchModelsFromSnapshots(engine, modelClass, containerUrls, modelUrls, loadOptions)
        : {};

    if (snapshotsResult.models) {
        return snapshotsResult.models;
    }

    if (!createWorker || !(snapshotsResult.loadInWorker || (await shouldLoadModelsInWorker(containerUrls, options)))) {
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
            for await (const chunkModels of worker.loadModels(modelClass, {
                ...loadOptions,
                containerUrl,
                snapshots: config.indexedDBSnapshotsEnabled,
            })) {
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
    snapshotsCleared = false;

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
