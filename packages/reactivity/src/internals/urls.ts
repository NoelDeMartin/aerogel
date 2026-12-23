import { reportErrorInBackground } from '@aerogel/reactivity/internals/errors';
import { createDocumentError, createDocumentsError } from '@aerogel/reactivity/internals/failures';
import type { DocumentFailures } from '@aerogel/reactivity/internals/failures';
import { arrayUnique, isInstanceOf, isTruthy, urlRoute } from '@noeldemartin/utils';
import { DocumentNotFoundError } from 'soukai-bis';
import type { LoadAllOptions, Model, ModelConstructor, ModelWithUrl } from 'soukai-bis';

async function findModel<T extends Model>(
    modelClass: ModelConstructor<T>,
    modelUrl: string,
): Promise<ModelWithUrl<T> | null> {
    try {
        const document = await modelClass.requireEngine().readDocument(urlRoute(modelUrl));

        return await modelClass.fromDocument(document).find(modelUrl, { includeSoftDeleted: true });
    } catch (error) {
        if (!isInstanceOf(error, DocumentNotFoundError)) {
            throw error;
        }

        return null;
    }
}

export interface UrlsLoader {
    load(urls: string[], options?: { force?: boolean }): Promise<void>;
    isMissing(url: string): boolean;
    forgetMissingUrls(documentUrls: string[]): void;
    clear(): void;
}

export interface UrlsLoaderOptions<T extends Model> {
    failures: DocumentFailures;
    getModel(url: string): ModelWithUrl<T> | undefined;
    deleteModel(model: ModelWithUrl<T>): void;
    mergeModels(
        models: ModelWithUrl<T>[],
        previousInstances: Map<string, ModelWithUrl<T> | undefined>,
        isFresh: (url: string) => boolean,
    ): Promise<void>;
    watchDocumentChanges<TResult>(operation: (changedDocuments: Set<string>) => Promise<TResult>): Promise<TResult>;
    getSyncBoot(): Promise<unknown> | null;
}

export async function loadModelsByUrl<T extends Model>(
    modelClass: ModelConstructor<T>,
    modelUrls: string[],
    options: LoadAllOptions,
): Promise<ModelWithUrl<T>[]> {
    const models = await Promise.all(
        modelUrls.map(async (modelUrl) => {
            try {
                return await findModel(modelClass, modelUrl);
            } catch (error) {
                await options.onDocumentError?.(error, urlRoute(modelUrl));

                return null;
            }
        }),
    );

    return models.filter(isTruthy);
}

export function createUrlsLoader<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: UrlsLoaderOptions<T>,
): UrlsLoader {
    const { failures } = options;
    const pendingUrls = new Map<string, Promise<void>>();
    const missingUrls = new Set<string>();

    async function load(urls: string[], loadOptions: { force?: boolean } = {}): Promise<void> {
        const unreadUrls = arrayUnique(urls).filter(
            (url) => loadOptions.force || (!options.getModel(url) && !pendingUrls.has(url)),
        );

        if (unreadUrls.length > 0) {
            const isCurrent = (url: string) => pendingUrls.get(url) === read;
            const read = readUrls(unreadUrls, isCurrent).finally(() => {
                for (const url of unreadUrls) {
                    isCurrent(url) && pendingUrls.delete(url);
                }
            });

            for (const url of unreadUrls) {
                pendingUrls.set(url, read);
            }
        }

        const getPendingReads = () => arrayUnique(urls.map((url) => pendingUrls.get(url)).filter(isTruthy));

        for (let reads = getPendingReads(); reads.length > 0; reads = getPendingReads()) {
            await Promise.all(reads);
        }
    }

    async function readUrls(urls: string[], isCurrent: (url: string) => boolean): Promise<void> {
        const syncBoot = options.getSyncBoot();

        syncBoot && (await syncBoot);

        return options.watchDocumentChanges(async (changedDocuments) => {
            const readFailures = new Map<string, Error>();
            const isFresh = (url: string) => isCurrent(url) && !changedDocuments.has(urlRoute(url));
            const previousInstances = new Map(urls.map((url) => [url, options.getModel(url)]));
            const models = await loadModelsByUrl(modelClass, urls, {
                onDocumentError: (documentError, documentUrl) =>
                    readFailures.set(documentUrl, createDocumentError(modelClass, documentError, documentUrl)),
            });
            const readModelUrls = new Set(models.map((model) => model.url));
            const unchangedUrls = urls.filter((url) => {
                const instance = options.getModel(url);

                return (
                    isFresh(url) && !readModelUrls.has(url) && (!instance || instance === previousInstances.get(url))
                );
            });
            const currentFailures = new Map(
                unchangedUrls.flatMap((url) => {
                    const failure = readFailures.get(urlRoute(url));

                    return failure ? [[urlRoute(url), failure] as const] : [];
                }),
            );

            failures.update(currentFailures);

            for (const url of unchangedUrls) {
                const instance = options.getModel(url);

                instance && options.deleteModel(instance);
            }

            await options.mergeModels(models, previousInstances, isFresh);

            failures.update(
                urls
                    .filter((url) => isFresh(url) && !readFailures.has(urlRoute(url)))
                    .map((url) => [urlRoute(url), null] as const),
            );

            updateMissingUrls(urls.filter((url) => isFresh(url) && !readFailures.has(urlRoute(url))));

            const outdatedUrls = urls.filter((url) => isCurrent(url) && !isFresh(url));

            urls.forEach((url) => isFresh(url) && pendingUrls.delete(url));

            if (currentFailures.size > 0) {
                reportErrorInBackground(createDocumentsError(modelClass, Array.from(currentFailures.values())));
            }

            outdatedUrls.length > 0 && (await readUrls(outdatedUrls, isCurrent));
        });
    }

    function updateMissingUrls(readableUrls: string[]): void {
        for (const url of readableUrls) {
            options.getModel(url) ? missingUrls.delete(url) : missingUrls.add(url);
        }
    }

    function forgetMissingUrls(documentUrls: string[]): void {
        const changedUrls = new Set(documentUrls);

        for (const url of missingUrls) {
            changedUrls.has(urlRoute(url)) && missingUrls.delete(url);
        }
    }

    return {
        load,
        isMissing: (url) => missingUrls.has(url),
        forgetMissingUrls,
        clear() {
            pendingUrls.clear();
            missingUrls.clear();
        },
    };
}
