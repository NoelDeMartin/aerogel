import 'soukai-bis/patch-zod';
import { setupSoukai } from '@aerogel/plugin-solid/utils/soukai';
import type { ModelsWorkerRequest, ModelsWorkerResponse } from '@aerogel/plugin-solid/workers/ModelsWorker';
import type { SolidDocument } from '@noeldemartin/solid-utils';
import { isDevelopment, isInstanceOf, isTruthy, toError } from '@noeldemartin/utils';
import { DocumentNotFoundError, IndexedDBEngine, getModelSnapshotKey, requireBootedModel } from 'soukai-bis';
import type { ModelConstructor, SerializedModel } from 'soukai-bis';

let engine: IndexedDBEngine | null = null;

function serializeDocumentError(error: unknown, documentUrl: string): SerializedDocumentError {
    const { name, message, stack } = toError(error);

    return { documentUrl, name, message, stack };
}

function writeSnapshotsInBackground(
    engine: IndexedDBEngine,
    modelClass: ModelConstructor,
    documents: { document: SolidDocument; data: SerializedModel[] }[],
): void {
    if (documents.length === 0) {
        return;
    }

    engine.writeSnapshots(getModelSnapshotKey(modelClass), documents).catch((error) => {
        if (!isDevelopment()) {
            return;
        }

        // oxlint-disable-next-line no-console
        console.warn(`Failed writing ${modelClass.modelName} snapshots`, error);
    });
}

const methods = {
    async boot(namespace: string): Promise<void> {
        const { default: models } = await import('virtual:aerogel-models');

        engine = new IndexedDBEngine();

        setupSoukai({ namespace, models, engine });
    },

    async *loadModels(
        modelName: string,
        containerUrl: string,
        depth?: number,
        snapshots: boolean = true,
    ): AsyncGenerator<ModelsWorkerModelsChunk> {
        if (!engine) {
            throw new Error('Models worker has not been booted');
        }

        const bootedEngine = engine;
        const modelClass = requireBootedModel(modelName);
        const documentsBatches = bootedEngine.readDocumentsInBatches(containerUrl, { depth });

        try {
            for await (const documents of documentsBatches) {
                const documentErrors: SerializedDocumentError[] = [];
                const documentsModels = await Promise.all(
                    Object.values(documents).map(async (document) => {
                        try {
                            return {
                                document,
                                models: await modelClass.fromDocument(document).all({ includeSoftDeleted: true }),
                            };
                        } catch (error) {
                            documentErrors.push(serializeDocumentError(error, document.url));

                            return null;
                        }
                    }),
                ).then((results) => results.filter(isTruthy));

                await Promise.all(
                    documentsModels.flatMap(({ models }) => models.map((model) => model.loadComputedAttributes())),
                );

                const serializedDocuments = documentsModels.map(({ document, models }) => ({
                    document,
                    data: models.map((model) => model.serialize({ documentSnapshot: snapshots })),
                }));

                if (snapshots) {
                    writeSnapshotsInBackground(bootedEngine, modelClass, serializedDocuments);
                }

                yield { models: serializedDocuments.flatMap(({ data }) => data), documentErrors };
            }
        } catch (error) {
            if (!isInstanceOf(error, DocumentNotFoundError)) {
                throw error;
            }
        }
    },
};

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
    return typeof value === 'object' && value !== null && Symbol.asyncIterator in value;
}

function respond(response: ModelsWorkerResponse): void {
    postMessage(response);
}

export interface SerializedDocumentError {
    documentUrl: string;
    name: string;
    message: string;
    stack?: string;
}

export interface ModelsWorkerModelsChunk {
    models: SerializedModel[];
    documentErrors: SerializedDocumentError[];
}

export type ModelsWorkerMethods = typeof methods;

addEventListener('message', async ({ data: { id, method, args } }: MessageEvent<ModelsWorkerRequest>) => {
    try {
        const result = (methods[method] as (...methodArgs: unknown[]) => unknown)(...args);

        if (!isAsyncIterable(result)) {
            respond({ id, type: 'done', value: await result });

            return;
        }

        for await (const chunk of result) {
            respond({ id, type: 'chunk', value: chunk });
        }

        respond({ id, type: 'done' });
    } catch (error) {
        respond({ id, type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
});
