import { getModelDocumentUrl } from '@aerogel/reactivity/internals/locations';
import { getRelatedContainerUrl } from '@aerogel/reactivity/internals/relation-containers';
import { arrayFrom, isInstanceOf, urlRoute } from '@noeldemartin/utils';
import {
    BelongsToManyRelation,
    BelongsToOneRelation,
    ContainsRelation,
    HasManyRelation,
    HasOneRelation,
    IsContainedByRelation,
} from 'soukai-bis';
import type { Model, ModelConstructor, Relation } from 'soukai-bis';

function getUrls(value: unknown): string[] {
    return arrayFrom(value, { ignoreEmptyValues: true }).filter((url) => typeof url === 'string');
}

function foreignValueKey(foreignKey: ForeignKey, value: unknown): string {
    return `${foreignKey.id}:${value}`;
}

function getRelationDocumentUrls(model: Model, relation: Relation): string[] {
    if (isInstanceOf(relation, BelongsToOneRelation) || isInstanceOf(relation, BelongsToManyRelation)) {
        return getUrls(model.getAttribute(relation.requireForeignKeyName())).map((url) => urlRoute(url));
    }

    if (isInstanceOf(relation, HasOneRelation) || isInstanceOf(relation, HasManyRelation)) {
        return relation.usingSameDocument && model.hasUrl() ? [getModelDocumentUrl(model)] : [];
    }

    if (isInstanceOf(relation, ContainsRelation)) {
        return getUrls(model.getAttribute('resourceUrls'));
    }

    if (isInstanceOf(relation, IsContainedByRelation)) {
        return getUrls(model.getContainerUrl());
    }

    return [];
}

export interface ForeignKey {
    id: string;
    name: string;
    relatedClass: ModelConstructor;
    containerUrl: string;
}

export function documentKey(documentUrl: string): string {
    return `document:${documentUrl}`;
}

export function containerKey(containerUrl: string): string {
    return `container:${containerUrl}`;
}

export function getAncestorContainerKeys(documentUrl: string): string[] {
    const keys: string[] = [];

    for (let index = documentUrl.indexOf('/'); index !== -1; index = documentUrl.indexOf('/', index + 1)) {
        keys.push(containerKey(documentUrl.slice(0, index + 1)));
    }

    return keys;
}

export function getForeignValueKeys(foreignKey: ForeignKey, related: Model): string[] {
    return arrayFrom(related.getAttribute(foreignKey.name), { ignoreEmptyValues: true }).map((value) =>
        foreignValueKey(foreignKey, value),
    );
}

export function getRelationForeignKey(model: Model, relation: Relation): ForeignKey | null {
    if (!isInstanceOf(relation, HasOneRelation) && !isInstanceOf(relation, HasManyRelation)) {
        return null;
    }

    const containerUrl = getRelatedContainerUrl(relation);

    if (relation.usingSameDocument || !model.getAttribute(relation.localKeyName) || !containerUrl) {
        return null;
    }

    const { relatedClass } = relation;
    const name = relation.requireForeignKeyName();

    return { id: `foreign-key:${relatedClass.modelName}:${name}:${containerUrl}`, name, relatedClass, containerUrl };
}

export function getRelationKeys(model: Model, relation: Relation): string[] {
    const relatedDocumentUrls = relation
        .getLoadedModels()
        .filter((related) => related.hasUrl())
        .map((related) => getModelDocumentUrl(related));
    const keys = [...relatedDocumentUrls, ...getRelationDocumentUrls(model, relation)].map((url) => documentKey(url));
    const foreignKey = getRelationForeignKey(model, relation);

    if (foreignKey) {
        keys.push(foreignKey.id, foreignValueKey(foreignKey, model.getAttribute(relation.localKeyName)));
    }

    return keys;
}
