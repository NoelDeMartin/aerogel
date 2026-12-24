import { triggerModel } from '@aerogel/reactivity/internals/reactive-models';
import { findInRelatedContainer, readsContainer } from '@aerogel/reactivity/internals/relation-containers';
import { belongsToRelation } from '@aerogel/reactivity/internals/relation-keys';
import { deepEquals, invade, isArray } from '@noeldemartin/utils';
import type { Model, MultiModelRelation, Relation, SchemaRelationDefinition } from 'soukai-bis';

function forgetRelated(relation: Relation, related: Model): void {
    invade(relation as MultiModelRelation, ['forgetRelated']).forgetRelated(related);
}

function findLoadedModel(relation: Relation, model: Model): Model | undefined {
    return relation
        .getLoadedModels()
        .find((loadedModel) => loadedModel === model || (loadedModel.url && loadedModel.url === model.url));
}

function hasOtherUnsavedModels(relation: Relation, model: Model): boolean {
    return relation.getLoadedModels().some((loadedModel) => loadedModel !== model && loadedModel.isDirty());
}

export interface RelatedModelChange {
    related: Model;
    deleted?: boolean;
    outdated?: boolean;
}

export async function updateRelation(
    parent: Model,
    name: string,
    definition: SchemaRelationDefinition,
    change: RelatedModelChange,
): Promise<void> {
    const { related, deleted } = change;
    const relation = parent.getRelation(name);

    if (!relation.loaded) {
        return;
    }

    const currentModel = findLoadedModel(relation, related);
    const isRelated = !deleted && belongsToRelation(related, parent, definition);

    if (!isRelated && !currentModel) {
        return;
    }

    if (isRelated && currentModel === related) {
        triggerModel(parent);

        return;
    }

    const reloadingKeepsDeletedInstance = deleted && currentModel === related;

    if (reloadingKeepsDeletedInstance) {
        forgetRelated(relation, related);
        triggerModel(parent);

        return;
    }

    if (isRelated && currentModel && deepEquals(currentModel.getAttributes(), related.getAttributes())) {
        return;
    }

    const reloadingReadsContainer = readsContainer(definition, relation);
    const reloadingDiscardsChanges = hasOtherUnsavedModels(relation, related);

    if (!reloadingReadsContainer && !reloadingDiscardsChanges) {
        await parent.loadRelation(name);

        return;
    }

    let newModel = isRelated ? related : null;

    if (newModel?.hasUrl() && reloadingReadsContainer) {
        newModel = await findInRelatedContainer(relation, newModel);
    }

    if (change.outdated) {
        return;
    }

    const replacedModel = findLoadedModel(relation, related);

    if (isRelated && (replacedModel === related || replacedModel?.isDirty())) {
        return;
    }

    const relatedModels = relation.getLoadedModels();
    const newModels = replacedModel
        ? relatedModels.flatMap((model) => (model === replacedModel ? (newModel ?? []) : model))
        : [...relatedModels, ...(newModel ? [newModel] : [])];

    await parent.setRelationModels(name, isArray(relation.related) ? newModels : (newModels.at(-1) ?? null));
}
