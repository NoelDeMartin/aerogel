import { config } from '@aerogel/reactivity/internals/config';
import { reportErrorInBackground } from '@aerogel/reactivity/internals/errors';
import {
    getModelDocumentUrl,
    getTrackedUrls,
    isTrackedDocument,
    isTrackedModel,
} from '@aerogel/reactivity/internals/locations';
import { createLoadOptions, readDocumentsModels } from '@aerogel/reactivity/internals/reading';
import {
    RELATIONS_RESTORE_CONCURRENCY,
    copyLoadedRelations,
    refreshContainerComputedAttributes,
    refreshLoadedRelations,
} from '@aerogel/reactivity/internals/relations';
import RelationsIndex from '@aerogel/reactivity/internals/RelationsIndex';
import { yieldToBrowser } from '@aerogel/reactivity/internals/tasks';
import UpdatedDocuments from '@aerogel/reactivity/internals/UpdatedDocuments';
import { Semaphore, urlRoute } from '@noeldemartin/utils';
import { InvalidationStrategies, isContainerClass, requireEngine } from 'soukai-bis';
import type { Model, ModelConstructor, ModelWithUrl } from 'soukai-bis';

export interface DocumentsRefresherOptions<T extends Model> {
    depth?: number;
    isActive(): boolean;
    getModel(url: string): ModelWithUrl<T> | undefined;
    getModels(): ModelWithUrl<T>[];
    getReaderUrls(): Set<string>;
    replaceModel(model: ModelWithUrl<T>): void;
    removeModel(model: ModelWithUrl<T>): void;
    onDocumentsRead(failureChanges: (readonly [string, Error | null])[], isActive: boolean): void;
    outdateReads(documentUrls: string[]): void;
    watchDocumentChanges<TResult>(operation: (changedDocuments: Set<string>) => Promise<TResult>): Promise<TResult>;
    watchCleared(): () => boolean;
}

export interface DocumentsRefresher {
    refreshDocuments(documentUrls: string[]): Promise<void>;
    clearIndex(): Promise<void>;
}

export function createDocumentsRefresher<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: DocumentsRefresherOptions<T>,
): DocumentsRefresher {
    const index = new RelationsIndex<T>();
    const untouchedModelsSemaphore = new Semaphore();

    async function refreshDocuments(documentUrls: string[]): Promise<void> {
        const isActive = options.isActive();
        const readerUrls = options.getReaderUrls();
        const usedDocumentUrls = new Set([
            ...Array.from(readerUrls, (url) => urlRoute(url)),
            ...options.getModels().map((model) => getModelDocumentUrl(model)),
        ]);
        const trackedUrls = getTrackedUrls(modelClass);
        const candidateUrls = documentUrls.filter(
            (url) =>
                usedDocumentUrls.has(url) ||
                (isActive &&
                    isTrackedDocument(url, trackedUrls, {
                        depth: options.depth,
                        includeContainers: isContainerClass(modelClass),
                    })),
        );

        options.outdateReads(documentUrls);

        const replacedUrls =
            candidateUrls.length > 0
                ? await refreshModelsFromDocuments(candidateUrls, {
                      isActive,
                      isIncluded: (model) =>
                          readerUrls.has(model.url) ||
                          !!options.getModel(model.url) ||
                          (isActive && isTrackedModel(model, trackedUrls, options.depth)),
                  })
                : new Set<string>();

        await untouchedModelsSemaphore.run(() => refreshUntouchedModels(documentUrls, replacedUrls));
    }

    async function refreshModelsFromDocuments(
        candidateUrls: string[],
        { isActive, isIncluded }: { isActive: boolean; isIncluded: (model: ModelWithUrl<T>) => boolean },
    ): Promise<Set<string>> {
        return options.watchDocumentChanges(async (changedDocuments) => {
            const replacedUrls = new Set<string>();
            const semaphore = new Semaphore(RELATIONS_RESTORE_CONCURRENCY);
            const wereCleared = options.watchCleared();
            const readFailures = new Map<string, Error>();

            const models = await readDocumentsModels(requireEngine(), modelClass, candidateUrls, {
                ...createLoadOptions(modelClass, readFailures, options.depth),
                ignoreNotFound: true,
                writeSnapshots: config.indexedDBSnapshotsEnabled,
            });
            const trackedModelsInDocuments = models.filter((model) => isIncluded(model));
            const hasComputedAttributes = modelClass.getComputedAttributeNames().length > 0;

            await Promise.all(
                trackedModelsInDocuments.map(async (model) => {
                    const trackedInstance = options.getModel(model.url);

                    replacedUrls.add(model.url);

                    if (trackedInstance || hasComputedAttributes) {
                        try {
                            await semaphore.run(() =>
                                trackedInstance
                                    ? copyLoadedRelations(trackedInstance, model)
                                    : model.loadComputedAttributes(),
                            );
                        } catch (modelError) {
                            reportErrorInBackground(modelError);
                        }
                    }

                    if (wereCleared() || changedDocuments.has(getModelDocumentUrl(model))) {
                        return;
                    }

                    options.replaceModel(model);
                }),
            );

            if (wereCleared()) {
                return replacedUrls;
            }

            const freshUrls = candidateUrls.filter((url) => !changedDocuments.has(url));
            const failureChanges = freshUrls.map((url) => [url, readFailures.get(url) ?? null] as const);

            options.onDocumentsRead(failureChanges, isActive);

            const freshUrlsSet = new Set(freshUrls);

            for (const model of options.getModels()) {
                if (freshUrlsSet.has(getModelDocumentUrl(model)) && !replacedUrls.has(model.url)) {
                    options.removeModel(model);
                }
            }

            const outdatedUrls = candidateUrls.filter((url) => changedDocuments.has(url));

            if (outdatedUrls.length > 0) {
                (await refreshModelsFromDocuments(outdatedUrls, { isActive, isIncluded })).forEach((url) =>
                    replacedUrls.add(url),
                );
            }

            return replacedUrls;
        });
    }

    async function refreshUntouchedModels(documentUrls: string[], replacedUrls: Set<string>): Promise<void> {
        const relationNames = Object.keys(modelClass.getRelations());
        const computedAttributeNames = modelClass.getComputedAttributeNames();

        if (relationNames.length === 0 && computedAttributeNames.length === 0) {
            return;
        }

        const models = options.getModels();
        const firstModel = models[0];

        if (!firstModel) {
            return;
        }

        const containerComputedAttributes = computedAttributeNames.filter(
            (name) => firstModel.getComputedAttribute(name).invalidationStrategy === InvalidationStrategies.Container,
        );

        if (relationNames.length === 0 && containerComputedAttributes.length === 0) {
            return;
        }

        const updatedDocuments = new UpdatedDocuments(documentUrls);

        await index.update(models, { includeContainers: containerComputedAttributes.length > 0 });

        for (const model of await index.findAffectedModels(updatedDocuments)) {
            if (replacedUrls.has(model.url)) {
                continue;
            }

            await yieldToBrowser();

            if (relationNames.some((relationName) => model.isRelationLoaded(relationName))) {
                try {
                    await refreshLoadedRelations(model, updatedDocuments);
                } catch (error) {
                    reportErrorInBackground(error);
                }
            }

            if (containerComputedAttributes.length > 0) {
                refreshContainerComputedAttributes(model, containerComputedAttributes, documentUrls);
            }
        }
    }

    function clearIndex(): Promise<void> {
        return untouchedModelsSemaphore.run(async () => index.clear());
    }

    return { refreshDocuments, clearIndex };
}
