import { getRelatedContainerUrl } from '@aerogel/reactivity/internals/relation-containers';
import { getRelatedKeys } from '@aerogel/reactivity/internals/relation-keys';
import type { RelatedModelChange } from '@aerogel/reactivity/internals/relation-updates';
import type { Semaphore } from '@noeldemartin/utils';
import type { Model, Relation, SchemaRelationDefinition } from 'soukai-bis';

export interface ContainerRead {
    modelsByKey: Promise<Map<unknown, Model[]>>;
    changesWhileReading: RelatedModelChange[];
}

export default class ContainersReader {
    private definition: SchemaRelationDefinition;
    private semaphore: Semaphore;
    private ongoingReads = new Map<string, ContainerRead>();

    constructor(definition: SchemaRelationDefinition, semaphore: Semaphore) {
        this.definition = definition;
        this.semaphore = semaphore;
    }

    public read(relation: Relation): ContainerRead {
        const containerUrl = getRelatedContainerUrl(relation);
        const ongoingRead = this.ongoingReads.get(containerUrl);

        if (ongoingRead) {
            return ongoingRead;
        }

        const read: ContainerRead = {
            modelsByKey: this.readModelsByKey(relation).finally(() => this.ongoingReads.delete(containerUrl)),
            changesWhileReading: [],
        };

        this.ongoingReads.set(containerUrl, read);

        return read;
    }

    public registerChange(change: RelatedModelChange): void {
        this.ongoingReads.forEach(({ changesWhileReading }) => changesWhileReading.push(change));
    }

    private async readModelsByKey(relation: Relation): Promise<Map<unknown, Model[]>> {
        const modelsByKey = new Map<unknown, Model[]>();

        for (const related of await this.semaphore.run(() => relation.loadAllRelatedModels())) {
            for (const key of new Set(getRelatedKeys(related, this.definition))) {
                const keyModels = modelsByKey.get(key);

                keyModels ? keyModels.push(related) : modelsByKey.set(key, [related]);
            }
        }

        return modelsByKey;
    }
}
