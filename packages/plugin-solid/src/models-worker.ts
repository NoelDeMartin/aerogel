import { createRpcEndpoint } from '@aerogel/core/workers-rpc';
import { bootWorkerSoukai, soukaiErrorSerializer } from '@aerogel/plugin-solid/workers-runtime';
import type { SolidDocument } from '@noeldemartin/solid-utils';
import { isDevelopment, isInstanceOf, isTruthy } from '@noeldemartin/utils';
import { DocumentNotFoundError, getModelSnapshotKey, requireBootedModel, serializeError } from 'soukai-bis';
import type { IndexedDBEngine, ModelConstructor, SerializedError, SerializedModel } from 'soukai-bis';

let engine: IndexedDBEngine | null = null;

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
        engine = await bootWorkerSoukai(namespace);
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
                            documentErrors.push({ documentUrl: document.url, error: serializeError(error) });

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

export interface SerializedDocumentError {
    documentUrl: string;
    error: SerializedError;
}

export interface ModelsWorkerModelsChunk {
    models: SerializedModel[];
    documentErrors: SerializedDocumentError[];
}

export type ModelsWorkerMethods = typeof methods;

createRpcEndpoint(self, methods, { errorSerializer: soukaiErrorSerializer });
