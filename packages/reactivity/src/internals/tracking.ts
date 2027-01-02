import { config } from '@aerogel/reactivity/internals/config';
import { reportErrorInBackground } from '@aerogel/reactivity/internals/errors';
import { trackDocumentFailures } from '@aerogel/reactivity/internals/failures';
import {
    getModelDocumentUrl,
    getTrackedUrls,
    isTrackedDocument,
    isTrackedModel,
    isTrackedUrl,
} from '@aerogel/reactivity/internals/locations';
import { readModels, uniqueModels } from '@aerogel/reactivity/internals/reading';
import { createDocumentsRefresher } from '@aerogel/reactivity/internals/refresh';
import {
    RELATIONS_RESTORE_CONCURRENCY,
    copyLoadedRelations,
    inheritComputedValues,
} from '@aerogel/reactivity/internals/relations';
import { createUrlsLoader } from '@aerogel/reactivity/internals/urls';
import { Semaphore, deepEquals, silenced, throttle, urlRoute } from '@noeldemartin/utils';
import { reactiveMap } from '@noeldemartin/utils/vue';
import type { ReactiveMap } from '@noeldemartin/utils/vue';
import { Sync, getSyncDeclaration } from 'soukai-bis';
import type { Model, ModelConstructor, ModelWithUrl } from 'soukai-bis';
import { computed, shallowRef, toRaw } from 'vue';
import type { ComputedRef, Ref } from 'vue';

interface TrackedModelData<T extends Model = Model> {
    depth?: number;
    modelsMap: ReactiveMap<ModelWithUrl<T>, string>;
    modelsArray: ComputedRef<ModelWithUrl<T>[]>;
    modelsWithUrls: ComputedRef<ModelWithUrl<T>[]>;
    state: Readonly<Ref<TrackedModelState<T>>>;
    loading: ComputedRef<boolean>;
    loaded: ComputedRef<boolean>;
    urlsReaders: Set<UrlsReader>;
    isRequested(): boolean;
    getModel(url: string): ModelWithUrl<T> | undefined;
    getUrlsError(urls: string[], previousError?: unknown): Error | null;
    load(): Promise<void>;
    getUnresolvedUrls(urls: string[]): string[];
    loadUrls(urls: string[], options?: { force?: boolean }): Promise<void>;
    refresh(options?: { reset?: boolean }): Promise<void>;
    refreshInBackground(): Promise<void>;
    refreshRequested(options?: { reset?: boolean }): Promise<void>;
    refreshDocuments(documentUrls: string[]): Promise<void>;
    clearIndex(): Promise<void>;
}

type TrackedModelState<T extends Model = Model> = { read: TrackedModelRead<T> | null } & (
    | { status: 'pending' }
    | { status: 'success' }
    | { status: 'error'; error: unknown }
);

interface TrackedModelRead<T extends Model> {
    promise: Promise<void>;
    models: Map<string, ModelWithUrl<T> | null>;
    failures: Map<string, Error | null>;
    documentUrls: Set<string>;
}

interface UrlsReader {
    getUrls(): string[];
    clear(): void;
    read(options?: { reset?: boolean }): Promise<void>;
}

type TrackedModelOptions = {
    load?: boolean;
    depth?: number;
};

let trackedModels: Map<ModelConstructor, TrackedModelData> = new Map();
let stopModelListeners: (() => void)[] = [];
let stopListeningSync: (() => void) | null = null;
let updatedDocumentsTimeout: ReturnType<typeof setTimeout> | null = null;
let updatedDocumentsFlush: Promise<void> = Promise.resolve();
const updatedDocumentUrls = new Set<string>();
let syncBoot: Promise<unknown> | null = null;
let clearsCount = 0;
const clearListeners = new Set<() => void>();

async function refreshUpdatedDocuments(documentUrls: string[]): Promise<void> {
    for (const { model, registration } of Sync.models) {
        if (!registration) {
            continue;
        }

        try {
            await trackedModels.get(model)?.refreshDocuments(documentUrls);
        } catch (error) {
            reportErrorInBackground(error);
        }
    }
}

function clearPendingUpdatedDocuments(): void {
    if (updatedDocumentsTimeout) {
        clearTimeout(updatedDocumentsTimeout);
        updatedDocumentsTimeout = null;
    }

    updatedDocumentUrls.clear();
}

function flushUpdatedDocuments(): Promise<void> {
    const documentUrls = Array.from(updatedDocumentUrls);

    clearPendingUpdatedDocuments();

    if (documentUrls.length === 0) {
        return updatedDocumentsFlush;
    }

    return (updatedDocumentsFlush = updatedDocumentsFlush
        .then(() => refreshUpdatedDocuments(documentUrls))
        .catch(async (error) => {
            reportErrorInBackground(error);
        }));
}

function queueUpdatedDocument(url: string): void {
    updatedDocumentUrls.add(url);

    updatedDocumentsTimeout ??= setTimeout(() => flushUpdatedDocuments(), config.syncRefreshInterval);
}

async function clearIndexes(): Promise<void> {
    await Promise.all(Array.from(trackedModels.values(), (data) => data.clearIndex()));
}

async function refreshContainers(modelClass: ModelConstructor): Promise<void> {
    await trackedModels.get(modelClass)?.refreshRequested();
}

export function listenSync(): void {
    if (stopListeningSync) {
        return;
    }

    stopListeningSync = Sync.listeners.add({
        onDocumentUpdated: (url) => queueUpdatedDocument(url),
        onDocumentDeleted: (url) => refreshUpdatedDocuments([url]),
        onSyncCompleted: () => flushUpdatedDocuments().then(() => clearIndexes()),
        onContainersUpdated: (modelClass) => refreshContainers(modelClass),
    });
}

function getModelSyncDepth(modelClass: ModelConstructor): number | undefined {
    const declaration = getSyncDeclaration(modelClass);

    return typeof declaration === 'object' ? declaration.depth : undefined;
}

function initializedTrackedModelsData<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: TrackedModelOptions = {},
): TrackedModelData<T> {
    let requested = false;
    let untrackedState: TrackedModelState<T> = { status: 'pending', read: null };
    const state = shallowRef<TrackedModelState<T>>(untrackedState);
    const failures = trackDocumentFailures(modelClass);
    const documentsReads = new Set<Set<string>>();
    const modelsMap = reactiveMap<ModelWithUrl<T>, string>(undefined, { key: (model) => model.url });
    const modelsArray = computed(() => modelsMap.values());

    const modelsOutsideCollectionMap = reactiveMap<ModelWithUrl<T>, string>(undefined, { key: (model) => model.url });
    const modelsWithUrls = computed(() =>
        uniqueModels([...modelsOutsideCollectionMap.values(), ...modelsMap.values()]),
    );
    const loading = computed(() => state.value.read !== null);
    const loaded = computed(() => state.value.status === 'success');
    const data: TrackedModelData<T> = {
        depth: options.depth ?? getModelSyncDepth(modelClass),
        modelsMap,
        modelsArray,
        modelsWithUrls,
        state,
        loading,
        loaded,
        urlsReaders: new Set(),
        isRequested: () => requested,
        getModel: (url) => modelsMap.get(url) ?? modelsOutsideCollectionMap.get(url),
        getUrlsError: (urls, previousError) => failures.getUrlsError(urls, previousError),
        async load() {
            if (loaded.value) {
                return;
            }

            await (untrackedState.read?.promise ?? data.refresh());

            if (untrackedState.status === 'error') {
                throw untrackedState.error;
            }
        },
        getUnresolvedUrls(urls) {
            const loadedUrls = loaded.value ? getTrackedUrls(modelClass) : [];

            return urls.filter(
                (url) => !urlsLoader.isMissing(url) && !isTrackedUrl(url, urlRoute(url), loadedUrls, data.depth),
            );
        },
        async loadUrls(urls, options = {}) {
            await urlsLoader.load(options.force ? urls : data.getUnresolvedUrls(urls), options);
        },
        refresh(options = {}) {
            const read: TrackedModelRead<T> = {
                promise: Promise.resolve(),
                models: new Map(),
                failures: new Map(),
                documentUrls: new Set(),
            };

            requested = true;
            read.promise = performRead(read);

            setState(options.reset ? { status: 'pending', read } : { ...untrackedState, read });

            return read.promise;
        },
        async refreshInBackground() {
            if (untrackedState.read) {
                await silenced(untrackedState.read.promise);

                return;
            }

            await reportFailure(data.refresh());
        },
        async refreshRequested(options = {}) {
            const refreshes = Array.from(data.urlsReaders, (reader) => reader.read(options));

            if (requested) {
                refreshes.push(reportFailure(data.refresh(options)));
            }

            if (options.reset) {
                clearModels();
            }

            await Promise.all(refreshes);
        },
        refreshDocuments: (documentUrls) => documentsRefresher.refreshDocuments(documentUrls),
        clearIndex: () => documentsRefresher.clearIndex(),
    };
    const urlsLoader = createUrlsLoader(modelClass, {
        failures,
        getModel: (url) => data.getModel(url),
        deleteModel,
        mergeModels: mergeTrackedInstances,
        watchDocumentChanges,
        getSyncBoot: () => syncBoot,
    });

    const documentsRefresher = createDocumentsRefresher(modelClass, {
        depth: data.depth,
        isActive: () => untrackedState.status === 'success' || untrackedState.read !== null,
        getModel: (url) => data.getModel(url),
        getModels: () => modelsWithUrls.value,
        getReaderUrls,
        replaceModel: (model) => replaceModel(model, { replace: true }),
        removeModel,
        onDocumentsRead,
        outdateReads,
        watchDocumentChanges,
        watchCleared: watchTrackedModelsCleared,
    });

    function onDocumentsRead(failureChanges: (readonly [string, Error | null])[], isActive: boolean): void {
        failures.update(failureChanges);
        failureChanges.forEach(([url, failure]) => {
            untrackedState.read?.failures.set(url, failure);
            isActive && untrackedState.read?.documentUrls.add(url);
        });
    }

    function setState(newState: TrackedModelState<T>): void {
        untrackedState = newState;
        state.value = newState;
    }

    async function reportFailure(refresh: Promise<void>): Promise<void> {
        try {
            await refresh;
        } catch (refreshError) {
            reportErrorInBackground(refreshError);
        }
    }

    async function watchDocumentChanges<TResult>(
        operation: (changedDocuments: Set<string>) => Promise<TResult>,
    ): Promise<TResult> {
        const changedDocuments = new Set<string>();

        documentsReads.add(changedDocuments);

        try {
            return await operation(changedDocuments);
        } finally {
            documentsReads.delete(changedDocuments);
        }
    }

    function onModelUpdated(model: T): void {
        const trackedInstance = model.hasUrl() && data.getModel(model.url);

        onModelDocumentChanged(model);
        replaceModel(model);

        if (
            trackedInstance &&
            trackedInstance !== toRaw(model) &&
            !trackedInstance.isDirty() &&
            !deepEquals(trackedInstance.getAttributes(), toRaw(model).getAttributes())
        ) {
            void urlsLoader.load([trackedInstance.url], { force: true });
        }
    }

    function onModelDocumentChanged(model: T): void {
        model.hasUrl() && outdateReads([getModelDocumentUrl(model)]);
    }

    function outdateReads(documentUrls: string[]): void {
        urlsLoader.forgetMissingUrls(documentUrls);

        for (const changedDocuments of documentsReads) {
            documentUrls.forEach((url) => changedDocuments.add(url));
        }
    }

    async function performRead(read: TrackedModelRead<T>): Promise<void> {
        const readFailures = new Map<string, Error>();
        const isOutdated = () => untrackedState.read !== read;

        try {
            if (syncBoot) {
                await syncBoot;

                discardChanges(read);
            }

            const models = await readModels(modelClass, {
                depth: data.depth,
                failures: readFailures,
                onChunk: throttle(
                    (chunkModels) =>
                        isOutdated() ||
                        loaded.value ||
                        modelsMap.reset(
                            withUnloadedTrackedInstances(withTrackedInstances(chunkModels, { inheritComputed: true })),
                        ),
                ),
            });

            const refreshedModels = loaded.value ? models : withTrackedInstances(models);

            isOutdated() || (await restoreLoadedRelations(refreshedModels, read.models));

            if (!isOutdated()) {
                const trackedUrls = getTrackedUrls(modelClass);
                const newFailures = failures.merge(readFailures, read.failures, (documentUrl) =>
                    isTrackedDocument(documentUrl, trackedUrls, { depth: data.depth, includeContainers: true }),
                );

                failures.addBeforeAndClearAfter(newFailures, () => resetModels(withChanges(refreshedModels, read)));
                setState({ status: 'success', read: null });

                return;
            }
        } catch (refreshError) {
            if (!isOutdated()) {
                fail(refreshError);

                throw refreshError;
            }
        }

        await waitForNewerRead();
    }

    async function waitForNewerRead(): Promise<void> {
        untrackedState.read && (await silenced(untrackedState.read.promise));
    }

    function discardChanges(read: TrackedModelRead<T>): void {
        read.models.clear();
        read.failures.clear();
        read.documentUrls.clear();
    }

    function fail(reason: unknown): void {
        setState({ status: 'error', error: reason, read: null });
        data.urlsReaders.forEach((reader) => reader.read({ reset: true }));
        clearModels();
    }

    function clearModels(): void {
        failures.reset();
        modelsMap.clear();
        modelsOutsideCollectionMap.clear();
    }

    function getReaderUrls(): Set<string> {
        return new Set(Array.from(data.urlsReaders).flatMap((reader) => reader.getUrls()));
    }

    function withChanges(models: ModelWithUrl<T>[], changes: TrackedModelRead<T>): ModelWithUrl<T>[] {
        const unchangedModels = models.filter((model) => !changes.documentUrls.has(getModelDocumentUrl(model)));
        const modelsByUrl = new Map(unchangedModels.map((model) => [model.url, model]));

        for (const [url, model] of changes.models) {
            if (model) {
                modelsByUrl.set(url, model);
            } else {
                modelsByUrl.delete(url);
            }
        }

        return Array.from(modelsByUrl.values());
    }

    function replaceModel(model: T, options: { replace?: boolean } = {}): void {
        if (!model.hasUrl()) {
            return;
        }

        const rawModel = toRaw(model);
        const documentUrl = getModelDocumentUrl(rawModel);
        const trackedInstance = data.getModel(rawModel.url);

        storeModel(options.replace || !trackedInstance ? rawModel : trackedInstance);

        if (isInCollection(rawModel)) {
            untrackedState.read?.models.set(rawModel.url, rawModel);
        }

        untrackedState.read?.failures.set(documentUrl, null);
        failures.has(documentUrl) && failures.update([[documentUrl, null]]);
    }

    function isInCollection(model: ModelWithUrl<T>): boolean {
        return isTrackedModel(model, getTrackedUrls(modelClass), data.depth);
    }

    function storeModel(model: ModelWithUrl<T>): void {
        const isOther = loaded.value && !isInCollection(model);
        const [targetMap, otherMap] = isOther
            ? [modelsOutsideCollectionMap, modelsMap]
            : [modelsMap, modelsOutsideCollectionMap];

        targetMap.replace(model);
        otherMap.get(model.url) && otherMap.delete(model);
    }

    function deleteModel(model: ModelWithUrl<T>): void {
        modelsMap.delete(model);
        modelsOutsideCollectionMap.delete(model);
    }

    function resetModels(models: ModelWithUrl<T>[]): void {
        const modelUrls = new Set(models.map((model) => model.url));
        const readerUrls = getReaderUrls();
        const otherModels = modelsWithUrls.value.filter(
            (model) => readerUrls.has(model.url) && !modelUrls.has(model.url) && !isInCollection(model),
        );

        otherModels.forEach(
            (model) => modelsOutsideCollectionMap.get(model.url) || modelsOutsideCollectionMap.add(model),
        );
        modelsMap.reset(models);
        modelsOutsideCollectionMap.reset(otherModels);
    }

    function removeModel(model: T): void {
        if (!model.hasUrl()) {
            return;
        }

        const rawModel = toRaw(model);

        deleteModel(rawModel);
        untrackedState.read?.models.set(rawModel.url, null);
    }

    async function mergeTrackedInstances(
        models: ModelWithUrl<T>[],
        previousInstances: Map<string, ModelWithUrl<T> | undefined>,
        isFresh: (url: string) => boolean,
    ): Promise<void> {
        for (const model of models) {
            const trackedInstance = data.getModel(model.url);
            const changedWhileReading = trackedInstance !== previousInstances.get(model.url);

            if (trackedInstance && changedWhileReading && !isNewerModel(model, trackedInstance)) {
                continue;
            }

            if (trackedInstance) {
                try {
                    await copyLoadedRelations(trackedInstance, model);
                } catch (error) {
                    reportErrorInBackground(error);
                }
            }

            isFresh(model.url) && storeModel(model);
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
                    reportErrorInBackground(error);
                }
            }),
        );
    }

    function withTrackedInstances(
        models: ModelWithUrl<T>[],
        options: { inheritComputed?: boolean } = {},
    ): ModelWithUrl<T>[] {
        return models.map((model) => {
            const trackedInstance = modelsMap.get(model.url);

            if (!trackedInstance) {
                return model;
            }

            if (!isNewerModel(model, trackedInstance)) {
                return trackedInstance;
            }

            if (options.inheritComputed) {
                inheritComputedValues(trackedInstance, model);
            }

            return model;
        });
    }

    function withUnloadedTrackedInstances(loadedModels: ModelWithUrl<T>[]): ModelWithUrl<T>[] {
        const loadedUrls = new Set(loadedModels.map((model) => model.url));

        return loadedModels.concat(modelsMap.values().filter((model) => !loadedUrls.has(model.url)));
    }

    trackedModels.set(modelClass, data);
    stopModelListeners.push(
        modelClass.on('created', ({ model }) => {
            onModelDocumentChanged(model);
            replaceModel(model);
        }),
        modelClass.on('deleted', ({ model }) => {
            onModelDocumentChanged(model);
            removeModel(model);
        }),
        modelClass.on('updated', ({ model }) => onModelUpdated(model)),
    );
    onTrackedModelsCleared(() => {
        urlsLoader.clear();
        setState({ status: 'pending', read: null });
        data.urlsReaders.forEach((reader) => reader.clear());
        clearModels();
    });

    return data;
}

function isNewerModel(model: Model, otherModel: Model): boolean {
    return (model.updatedAt?.getTime() ?? 0) > (otherModel.updatedAt?.getTime() ?? 0);
}

export function getTrackedModelsMap(): Map<ModelConstructor, TrackedModelData> {
    return trackedModels;
}

export function onTrackedModelsCleared(listener: () => void): () => void {
    clearListeners.add(listener);

    return () => clearListeners.delete(listener);
}

export function watchTrackedModelsCleared(): () => boolean {
    const initialCount = clearsCount;

    return () => clearsCount !== initialCount;
}

export function refreshModelsAfterSyncBoot(boot: Promise<void>): void {
    const settledBoot = silenced(boot).then(() => {
        syncBoot === settledBoot && (syncBoot = null);
    });

    syncBoot = settledBoot;

    trackedModels.forEach((data) => void data.refreshRequested({ reset: true }));
}

export function notifyTrackedModelsCleared(): void {
    clearsCount++;
    clearListeners.forEach((listener) => listener());
}

export function resetTrackedModels(): void {
    void clearIndexes();

    trackedModels = new Map();
    syncBoot = null;
    clearsCount++;

    stopModelListeners.forEach((stop) => stop());
    stopModelListeners = [];
    stopListeningSync?.();
    stopListeningSync = null;
    clearPendingUpdatedDocuments();
    updatedDocumentsFlush = Promise.resolve();

    clearListeners.clear();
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

    if (options.load && !data.loaded.value) {
        void data.refreshInBackground();
    }

    return data;
}
