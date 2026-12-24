import { getModelDocumentUrl, isDocumentInContainer } from '@aerogel/reactivity/internals/locations';
import { HasManyRelation, HasOneRelation } from 'soukai-bis';
import type { Model, ModelWithUrl, Relation, SchemaRelationDefinition } from 'soukai-bis';

export function getRelatedContainerUrl(relation: Relation): string {
    return relation.resolveRelatedContainerUrl() ?? relation.relatedClass.defaultContainerUrl;
}

export function readsContainer(definition: SchemaRelationDefinition, relation: Relation): boolean {
    return (
        !relation.usingSameDocument &&
        (definition.relationClass === HasManyRelation || definition.relationClass === HasOneRelation)
    );
}

export async function findInRelatedContainer(relation: Relation, model: ModelWithUrl): Promise<Model | null> {
    if (!isDocumentInContainer(getModelDocumentUrl(model), getRelatedContainerUrl(relation))) {
        return null;
    }

    return model.static().find(model.url);
}
