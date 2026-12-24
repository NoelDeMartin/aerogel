import { reportErrorInBackground } from '@aerogel/reactivity/internals/errors';
import { getModelDocumentUrl, isDocumentInContainer } from '@aerogel/reactivity/internals/locations';
import { arrayFrom, isInstanceOf, urlRoute } from '@noeldemartin/utils';
import {
    BelongsToManyRelation,
    BelongsToOneRelation,
    ContainsRelation,
    DocumentNotFoundError,
    HasManyRelation,
    HasOneRelation,
    IsContainedByRelation,
    requireEngine,
} from 'soukai-bis';
import type { Model, ModelConstructor, Relation } from 'soukai-bis';
import { toRaw } from 'vue';

function matchesForeignKey(model: Model, foreignKeyName: string, localKey: unknown): boolean {
    const foreignValue = model.getAttribute(foreignKeyName);

    return Array.isArray(foreignValue) ? foreignValue.includes(localKey) : foreignValue === localKey;
}

function readUpdatedRelationModels(
    relatedClass: ModelConstructor,
    documentUrl: string,
    cache: UpdatedRelationModelsCache,
): Promise<{ models: Model[]; hasError: boolean }> {
    const key = `${relatedClass.modelName}:${documentUrl}`;
    const cached = cache.get(key);

    if (cached) {
        return cached;
    }

    const promise = requireEngine()
        .readDocument(documentUrl)
        .then((document) => relatedClass.fromDocument(document).all({ includeSoftDeleted: true }))
        .then((models) => ({ models, hasError: false }))
        .catch((error) => ({
            models: [],
            hasError: !isInstanceOf(error, DocumentNotFoundError),
        }));

    cache.set(key, promise);

    return promise;
}

async function isHasRelationAffectedByDocuments(
    model: Model,
    relation: HasOneRelation | HasManyRelation,
    documentUrls: Set<string>,
    updatedRelationModels: UpdatedRelationModelsCache,
): Promise<boolean> {
    if (relation.usingSameDocument) {
        return model.hasUrl() && documentUrls.has(getModelDocumentUrl(model));
    }

    const localKey = model.getAttribute(relation.localKeyName);
    const containerUrl = relation.resolveRelatedContainerUrl() ?? relation.relatedClass.defaultContainerUrl;

    if (!localKey || !containerUrl) {
        return false;
    }

    const foreignKeyName = relation.requireForeignKeyName();

    for (const documentUrl of documentUrls) {
        if (documentUrl.endsWith('/') || !isDocumentInContainer(documentUrl, containerUrl)) {
            continue;
        }

        const { models, hasError } = await readUpdatedRelationModels(
            relation.relatedClass,
            documentUrl,
            updatedRelationModels,
        );

        if (hasError || models.some((related) => matchesForeignKey(related, foreignKeyName, localKey))) {
            return true;
        }
    }

    return false;
}

async function isRelationAffectedByDocuments(
    model: Model,
    relation: Relation,
    relatedModels: Model[],
    documentUrls: Set<string>,
    updatedRelationModels: UpdatedRelationModelsCache,
): Promise<boolean> {
    if (relatedModels.some((related) => related.hasUrl() && documentUrls.has(getModelDocumentUrl(related)))) {
        return true;
    }

    if (isInstanceOf(relation, BelongsToOneRelation) || isInstanceOf(relation, BelongsToManyRelation)) {
        const foreignKeys = arrayFrom(model.getAttribute(relation.requireForeignKeyName()), {
            ignoreEmptyValues: true,
        });

        return foreignKeys.some((url) => typeof url === 'string' && documentUrls.has(urlRoute(url)));
    }

    if (isInstanceOf(relation, HasOneRelation) || isInstanceOf(relation, HasManyRelation)) {
        return isHasRelationAffectedByDocuments(model, relation, documentUrls, updatedRelationModels);
    }

    if (isInstanceOf(relation, ContainsRelation)) {
        const resourceUrls = arrayFrom(model.getAttribute('resourceUrls'), { ignoreEmptyValues: true });

        return resourceUrls.some((url) => typeof url === 'string' && documentUrls.has(url));
    }

    if (isInstanceOf(relation, IsContainedByRelation)) {
        const containerUrl = model.getContainerUrl();

        return !!containerUrl && documentUrls.has(containerUrl);
    }

    return false;
}

export const RELATIONS_RESTORE_CONCURRENCY = 10;

export type UpdatedRelationModelsCache = Map<string, Promise<{ models: Model[]; hasError: boolean }>>;

export function hasRelation(modelClass: ModelConstructor, name: string): boolean {
    return Object.hasOwn(modelClass.getRelations(), name);
}

export function inheritComputedValues(source: Model, target: Model): void {
    if (source === target) {
        return;
    }

    for (const name of target.static().getComputedAttributeNames()) {
        const sourceValue = source.getComputedAttribute(name).value;
        const targetAttribute = target.getComputedAttribute(name);

        if (sourceValue === undefined || targetAttribute.value !== undefined) {
            continue;
        }

        targetAttribute.setValue(sourceValue);
        targetAttribute.updateValue({ refresh: true }).catch((error) => reportErrorInBackground(error));
    }
}

export function refreshContainerComputedAttributes(
    model: Model,
    attributeNames: string[],
    documentUrls: string[],
): void {
    const containerUrl = model.getContainerUrl();

    if (!containerUrl || !documentUrls.some((url) => url.startsWith(containerUrl))) {
        return;
    }

    for (const name of attributeNames) {
        const attribute = model.getComputedAttribute(name);

        if (attribute.value === undefined) {
            continue;
        }

        attribute.updateValue({ refresh: true }).catch((error) => reportErrorInBackground(error));
    }
}

export async function refreshLoadedRelations(
    model: Model,
    documentUrls: Set<string>,
    updatedRelationModels: UpdatedRelationModelsCache,
    visited: Set<Model> = new Set(),
): Promise<void> {
    const rawModel = toRaw(model);

    if (visited.has(rawModel)) {
        return;
    }

    visited.add(rawModel);

    for (const relationName of Object.keys(model.static().getRelations())) {
        if (!model.isRelationLoaded(relationName)) {
            continue;
        }

        const relation = model.getRelation(relationName);
        const relatedModels = relation.getLoadedModels();

        if (
            !(await isRelationAffectedByDocuments(model, relation, relatedModels, documentUrls, updatedRelationModels))
        ) {
            for (const related of relatedModels) {
                await refreshLoadedRelations(related, documentUrls, updatedRelationModels, visited);
            }

            continue;
        }

        await model.loadRelation(relationName);

        for (const related of model.getRelation(relationName).getLoadedModels()) {
            const previous = relatedModels.find((relatedModel) => relatedModel.url && relatedModel.url === related.url);

            if (previous) {
                await copyLoadedRelations(previous, related);
            }
        }
    }
}

export async function copyLoadedRelations(source: Model, target: Model, path: Set<Model> = new Set()): Promise<void> {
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

    inheritComputedValues(source, target);
}
