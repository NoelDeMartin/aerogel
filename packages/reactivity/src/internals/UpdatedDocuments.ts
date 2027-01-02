import { isDocumentInContainer } from '@aerogel/reactivity/internals/locations';
import {
    documentKey,
    getAncestorContainerKeys,
    getForeignValueKeys,
    getRelationForeignKey,
    getRelationKeys,
} from '@aerogel/reactivity/internals/relation-dependencies';
import type { ForeignKey } from '@aerogel/reactivity/internals/relation-dependencies';
import { isInstanceOf } from '@noeldemartin/utils';
import { DocumentNotFoundError, requireEngine } from 'soukai-bis';
import type { Model, ModelConstructor, Relation } from 'soukai-bis';

interface DocumentModels {
    models: Model[];
    hasError: boolean;
}

export default class UpdatedDocuments {
    public readonly keys: Set<string>;
    private documentModels = new Map<string, Promise<DocumentModels>>();
    private foreignKeys = new Map<string, Promise<Set<string>>>();

    constructor(private urls: string[]) {
        this.keys = new Set(urls.flatMap((url) => [documentKey(url), ...getAncestorContainerKeys(url)]));
    }

    public async affectRelation(model: Model, relation: Relation): Promise<boolean> {
        const relationKeys = getRelationKeys(model, relation);

        if (relationKeys.some((key) => this.keys.has(key))) {
            return true;
        }

        const foreignKey = getRelationForeignKey(model, relation);

        if (!foreignKey) {
            return false;
        }

        const affectedKeys = await this.getForeignKeys(foreignKey);

        return relationKeys.some((key) => affectedKeys.has(key));
    }

    public getForeignKeys(foreignKey: ForeignKey): Promise<Set<string>> {
        const keys = this.foreignKeys.get(foreignKey.id) ?? this.readForeignKeys(foreignKey);

        this.foreignKeys.set(foreignKey.id, keys);

        return keys;
    }

    private async readForeignKeys(foreignKey: ForeignKey): Promise<Set<string>> {
        const keys = new Set<string>();

        for (const url of this.urls) {
            if (url.endsWith('/') || !isDocumentInContainer(url, foreignKey.containerUrl)) {
                continue;
            }

            const { models, hasError } = await this.getDocumentModels(foreignKey.relatedClass, url);

            if (hasError) {
                keys.add(foreignKey.id);
            }

            models.flatMap((related) => getForeignValueKeys(foreignKey, related)).forEach((key) => keys.add(key));
        }

        return keys;
    }

    private getDocumentModels(modelClass: ModelConstructor, url: string): Promise<DocumentModels> {
        const cacheKey = `${modelClass.modelName}:${url}`;
        const documentModels = this.documentModels.get(cacheKey) ?? this.readDocumentModels(modelClass, url);

        this.documentModels.set(cacheKey, documentModels);

        return documentModels;
    }

    private async readDocumentModels(modelClass: ModelConstructor, url: string): Promise<DocumentModels> {
        try {
            const document = await requireEngine().readDocument(url);
            const models = await modelClass.fromDocument(document).all({ includeSoftDeleted: true });

            return { models, hasError: false };
        } catch (error) {
            return { models: [], hasError: !isInstanceOf(error, DocumentNotFoundError) };
        }
    }
}
