import { arrayFrom } from '@noeldemartin/utils';
import { BelongsToManyRelation, BelongsToOneRelation, ContainsRelation, IsContainedByRelation } from 'soukai-bis';
import type { Model, SchemaRelationDefinition } from 'soukai-bis';

function getValues(value: unknown): unknown[] {
    return arrayFrom(value, { ignoreEmptyValues: true });
}

function isRelationClass(definition: SchemaRelationDefinition, relationClasses: Function[]): boolean {
    return relationClasses.some(
        (relationClass) =>
            definition.relationClass === relationClass || definition.relationClass.prototype instanceof relationClass,
    );
}

export function getParentKeys(parent: Model, definition: SchemaRelationDefinition): unknown[] {
    if (isRelationClass(definition, [IsContainedByRelation])) {
        return getValues(parent.getContainerUrl());
    }

    if (isRelationClass(definition, [BelongsToOneRelation, BelongsToManyRelation])) {
        return getValues(parent.getAttribute(definition.options.foreignKey as string));
    }

    return getValues(parent.getAttribute(definition.options.localKey ?? 'url'));
}

export function getRelatedKeys(related: Model, definition: SchemaRelationDefinition): unknown[] {
    if (isRelationClass(definition, [ContainsRelation])) {
        return getValues(related.getContainerUrl());
    }

    if (isRelationClass(definition, [IsContainedByRelation, BelongsToOneRelation, BelongsToManyRelation])) {
        return getValues(related.getAttribute(definition.options.localKey ?? 'url'));
    }

    return getValues(related.getAttribute(definition.options.foreignKey as string));
}

export function getOriginalRelatedKeys(related: Model, { options }: SchemaRelationDefinition): unknown[] {
    return getValues(related.getOriginalAttribute(options.foreignKey as string));
}

export function belongsToRelation(related: Model, parent: Model, definition: SchemaRelationDefinition): boolean {
    const parentKeys = getParentKeys(parent, definition);

    return !related.isSoftDeleted() && getRelatedKeys(related, definition).some((key) => parentKeys.includes(key));
}
