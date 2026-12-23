import { WorkerClient } from '@aerogel/core';
import type { ModelsWorkerMethods } from '@aerogel/plugin-solid/models-worker';
import { soukaiErrorSerializer } from '@aerogel/plugin-solid/workers/errors';
import type { ModelsWorker as ReactivityModelsWorker } from '@aerogel/reactivity';
import { restoreError } from 'soukai-bis';
import type { Model, ModelConstructor, ModelWithUrl } from 'soukai-bis';

export default class ModelsWorker extends WorkerClient<ModelsWorkerMethods> implements ReactivityModelsWorker {
    protected override readonly errorSerializer = soukaiErrorSerializer;

    public async *loadModels<T extends Model>(
        modelClass: ModelConstructor<T>,
        options: {
            containerUrl?: string;
            depth?: number;
            snapshots?: boolean;
            onDocumentError?: (error: Error, documentUrl: string) => unknown;
        } = {},
    ): AsyncGenerator<ModelWithUrl<T>[]> {
        const endpoint = await this.getEndpoint();

        for await (const { models, documentErrors } of endpoint.stream(
            'loadModels',
            modelClass.modelName,
            options.containerUrl ?? modelClass.defaultContainerUrl,
            options.depth,
            options.snapshots ?? true,
        )) {
            for (const { error, documentUrl } of documentErrors) {
                options.onDocumentError?.(restoreError(error), documentUrl);
            }

            const hydratedModels = await Promise.all(
                models.map((serializedModel) => modelClass.hydrate(serializedModel)),
            );

            yield hydratedModels.filter((model) => model.hasUrl());
        }
    }

    protected async createWebWorker(): Promise<Worker> {
        const { default: WebWorker } = await import('virtual:aerogel-models-worker');

        return new WebWorker();
    }
}
