import { reportErrorInBackground } from '@aerogel/reactivity/internals/errors';
import type UpdatedDocuments from '@aerogel/reactivity/internals/UpdatedDocuments';
import type { Model, ModelConstructor } from 'soukai-bis';
import { toRaw } from 'vue';

export const RELATIONS_RESTORE_CONCURRENCY = 10;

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
    updatedDocuments: UpdatedDocuments,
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

        if (!(await updatedDocuments.affectRelation(model, relation))) {
            for (const related of relatedModels) {
                await refreshLoadedRelations(related, updatedDocuments, visited);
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
