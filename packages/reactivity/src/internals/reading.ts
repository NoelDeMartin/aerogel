import { config } from '@aerogel/reactivity/internals/config';
import { reportDevelopmentError, reportErrorInBackground } from '@aerogel/reactivity/internals/errors';
import { createDocumentError } from '@aerogel/reactivity/internals/failures';
import { getTrackedUrls } from '@aerogel/reactivity/internals/locations';
import { loadModelsByUrl } from '@aerogel/reactivity/internals/urls';
import type { ModelsWorker } from '@aerogel/reactivity/lib/config';
import { arrayUnique, isDevelopment, isInstanceOf, isTruthy } from '@noeldemartin/utils';
import {
    DocumentNotFoundError,
    IndexedDBEngine,
    InvalidationStrategies,
    getEngine,
    getModelSnapshotKey,
} from 'soukai-bis';
import type { Engine, LoadAllOptions, Model, ModelConstructor, ModelWithUrl, SerializedModel } from 'soukai-bis';

let modelsWorker: ModelsWorker | null = null;
let snapshotsCleared = false;

const WORKER_THRESHOLD = 100;

type SolidDocument = Awaited<ReturnType<Engine['readDocument']>>;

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
    documentsModels: { document: SolidDocument; models: Model[] }[],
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

function hasUnloadedDocumentComputedAttributes(model: Model): boolean {
    return model
        .static()
        .getComputedAttributeNames()
        .some((name) => {
            const attribute = model.getComputedAttribute(name);

            return attribute.invalidationStrategy === InvalidationStrategies.Document && attribute.value === undefined;
        });
}

async function loadModelsFromDocuments<T extends Model>(
    engine: IndexedDBEngine,
    modelClass: ModelConstructor<T>,
    documentUrls: string[],
    options: LoadAllOptions,
): Promise<ModelWithUrl<T>[]> {
    return readDocumentsModels(engine, modelClass, documentUrls, {
        ...options,
        loadComputedAttributes: true,
        writeSnapshots: true,
    });
}

async function hydrateSnapshots<T extends Model>(
    modelClass: ModelConstructor<T>,
    snapshots: Record<string, SerializedModel[]>,
): Promise<{ models: ModelWithUrl<T>[]; failedDocumentUrls: string[] }> {
    const failedDocumentUrls: string[] = [];
    const documentsModels = await Promise.all(
        Object.entries(snapshots).map(async ([documentUrl, documentSnapshots]) => {
            try {
                const models = await Promise.all(documentSnapshots.map((snapshot) => modelClass.hydrate(snapshot)));

                if (models.some(hasUnloadedDocumentComputedAttributes)) {
                    failedDocumentUrls.push(documentUrl);

                    return [];
                }

                return models;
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

async function tryReadModelsFromSnapshots<T extends Model>(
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

export function uniqueModels<T extends Model>(models: ModelWithUrl<T>[]): ModelWithUrl<T>[] {
    return Array.from(new Map(models.map((model) => [model.url, model])).values());
}

export function createLoadOptions<T extends Model>(
    modelClass: ModelConstructor<T>,
    failures: Map<string, Error>,
    depth?: number,
): LoadAllOptions {
    return {
        depth,
        includeSoftDeleted: true,
        onDocumentError(error, documentUrl) {
            const failure = createDocumentError(modelClass, error, documentUrl);

            failures.set(documentUrl, failure);
            reportErrorInBackground(failure);
        },
    };
}

export async function readDocumentsModels<T extends Model>(
    engine: Engine,
    modelClass: ModelConstructor<T>,
    documentUrls: string[],
    options: LoadAllOptions & {
        loadComputedAttributes?: boolean;
        ignoreNotFound?: boolean;
        writeSnapshots?: boolean;
    },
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

                if (options.loadComputedAttributes) {
                    await Promise.all(models.map((model) => model.loadComputedAttributes()));
                }

                return { document, models };
            } catch (error) {
                if (options.ignoreNotFound && isInstanceOf(error, DocumentNotFoundError)) {
                    return null;
                }

                await options.onDocumentError?.(error, documentUrl);

                return null;
            }
        }),
    ).then((results) => results.filter(isTruthy));

    if (options.writeSnapshots && isInstanceOf(engine, IndexedDBEngine)) {
        writeSnapshotsInBackground(
            engine,
            modelClass,
            documentsModels.filter(
                ({ document, models }) =>
                    !document.url.endsWith('/') && !models.some(hasUnloadedDocumentComputedAttributes),
            ),
        );
    }

    return documentsModels.flatMap(({ models }) => models);
}

export async function readModels<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: { depth?: number; failures: Map<string, Error>; onChunk(models: ModelWithUrl<T>[]): unknown },
): Promise<ModelWithUrl<T>[]> {
    const loadOptions = createLoadOptions(modelClass, options.failures, options.depth);
    const urls = getTrackedUrls(modelClass);
    const containerUrls = urls.filter((url) => url.endsWith('/'));
    const modelUrls = urls.filter((url) => !url.endsWith('/'));
    const createWorker = config.createModelsWorker;
    const engine = getEngine();
    const snapshotsResult = isInstanceOf(engine, IndexedDBEngine)
        ? await tryReadModelsFromSnapshots(engine, modelClass, containerUrls, modelUrls, loadOptions)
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
            reportErrorInBackground(
                new Error(`Failed loading ${modelClass.modelName} models, retrying without the models worker`, {
                    cause: error,
                }),
            );
        }

        return uniqueModels([...urlModels, ...(await loadModelsByContainer(modelClass, containerUrls, loadOptions))]);
    }
}

export function resetModelsReading(): void {
    modelsWorker?.terminate();
    modelsWorker = null;
    snapshotsCleared = false;
}
