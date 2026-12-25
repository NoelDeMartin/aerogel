import {
    isComputedAttributeLoaded,
    loadReactiveComputedAttribute,
    trackModel,
} from '@aerogel/reactivity/internals/reactive-models';
import { readsContainer } from '@aerogel/reactivity/internals/relation-containers';
import { getParentKeys, getRelatedKeys } from '@aerogel/reactivity/internals/relation-keys';
import { getRelationObserver, relationsSemaphore } from '@aerogel/reactivity/internals/relation-observers';
import { updateRelation } from '@aerogel/reactivity/internals/relation-updates';
import type RelationObserver from '@aerogel/reactivity/internals/RelationObserver';
import { hasRelation } from '@aerogel/reactivity/internals/relations';
import { reactiveModel } from '@aerogel/reactivity/lib/models';
import { arrayEquals } from '@noeldemartin/utils';
import { ComputedAttribute, HasManyRelation } from 'soukai-bis';
import type { Model, ModelConstructor } from 'soukai-bis';
import { toRaw } from 'vue';

interface DeclaredRelation {
    observer: RelationObserver;
    nested: DeclaredRelations;
}

export default class DeclaredRelations {
    private relations: DeclaredRelation[] = [];
    private computedAttributes: string[] = [];

    constructor(modelClasses: ModelConstructor[], paths: readonly string[]) {
        for (const [name, nestedPaths] of this.groupPaths(paths)) {
            if (modelClasses.some((modelClass) => modelClass.hasComputedAttribute(name))) {
                if (nestedPaths.length > 0) {
                    throw new Error(
                        `Can't load '${name}.${nestedPaths[0]}' because '${name}' is a computed attribute in the ${modelClasses[0]?.modelName} model.`,
                    );
                }

                this.computedAttributes.push(name);

                continue;
            }

            const parentClass = modelClasses.find((modelClass) => hasRelation(modelClass, name));

            if (!parentClass) {
                throw new Error(
                    `Can't load '${name}' because it's not a relation nor a computed attribute in the ${modelClasses[0]?.modelName} model.`,
                );
            }

            const observer = getRelationObserver(parentClass, name);

            this.relations.push({
                observer,
                nested: new DeclaredRelations(observer.relatedClasses, nestedPaths),
            });
        }
    }

    public isEmpty(): boolean {
        return this.relations.length === 0 && this.computedAttributes.length === 0;
    }

    public arePresentIn(model: Model): boolean {
        const rawModel = toRaw(model);
        const modelClass = rawModel.static();

        return (
            this.computedAttributes.every(
                (name) =>
                    !modelClass.hasComputedAttribute(name) || rawModel.getComputedAttribute(name).value !== undefined,
            ) &&
            this.relations.every(
                ({ observer: { name }, nested }) =>
                    !hasRelation(modelClass, name) ||
                    (rawModel.isRelationLoaded(name) &&
                        rawModel
                            .getRelation(name)
                            .getLoadedModels()
                            .every((related) => nested.arePresentIn(related))),
            )
        );
    }

    public isLoaded(model: Model): boolean {
        const rawModel = toRaw(model);
        const target = reactiveModel(model);
        let loaded = this.computedAttributes.every(
            (name) => !rawModel.static().hasComputedAttribute(name) || isComputedAttributeLoaded(rawModel, name),
        );

        for (const { observer, nested } of this.relations) {
            if (!hasRelation(rawModel.static(), observer.name)) {
                continue;
            }

            observer.observe(rawModel);

            if (!target.isRelationLoaded(observer.name) || this.hasOutdatedKeys(rawModel, observer)) {
                loaded = false;

                continue;
            }

            const modelRelation = rawModel.getRelation(observer.name);

            ComputedAttribute.markRelationInUse(modelRelation);

            for (const related of modelRelation.getLoadedModels()) {
                trackModel(related);

                loaded = nested.isLoaded(related) && loaded;
            }
        }

        return loaded;
    }

    public async load(model: Model): Promise<void> {
        const rawModel = toRaw(model);

        await Promise.all([
            ...this.computedAttributes
                .filter((name) => rawModel.static().hasComputedAttribute(name))
                .map((name) => loadReactiveComputedAttribute(rawModel, name)),
            ...this.relations
                .filter(({ observer }) => hasRelation(rawModel.static(), observer.name))
                .map((relation) => this.loadRelationTree(rawModel, relation)),
        ]);
    }

    private groupPaths(paths: readonly string[]): Map<string, string[]> {
        const groups = new Map<string, string[]>();

        for (const path of paths) {
            const [name = '', ...nestedNames] = path.split('.');
            const nestedPaths = groups.get(name) ?? [];

            if (nestedNames.length > 0) {
                nestedPaths.push(nestedNames.join('.'));
            }

            groups.set(name, nestedPaths);
        }

        return groups;
    }

    private async loadRelationTree(parent: Model, { observer, nested }: DeclaredRelation): Promise<void> {
        const { name, definition, loadedKeys } = observer;
        const keys = getParentKeys(parent, definition);

        observer.observe(parent);

        if (!parent.isRelationLoaded(name) || this.hasOutdatedKeys(parent, observer)) {
            await this.loadRelation(parent, observer);

            loadedKeys.set(parent, keys);
        }

        if (nested.isEmpty()) {
            return;
        }

        await Promise.all(
            parent
                .getRelation(name)
                .getLoadedModels()
                .map((related) => nested.load(related)),
        );
    }

    private async loadRelation(parent: Model, observer: RelationObserver): Promise<void> {
        const { name, definition, containersReader } = observer;
        const relation = parent.getRelation(name);

        if (relation.loaded || !readsContainer(definition, relation)) {
            await relationsSemaphore.run(() => parent.loadRelation(name));

            return;
        }

        const read = containersReader.read(relation);
        const modelsByKey = await read.modelsByKey;

        if (relation.loaded) {
            return;
        }

        const relatedModels = getParentKeys(parent, definition).flatMap((key) => modelsByKey.get(key) ?? []);

        await parent.setRelationModels(
            name,
            definition.relationClass === HasManyRelation ? relatedModels : (relatedModels[0] ?? null),
        );

        for (const change of read.changesWhileReading) {
            await updateRelation(parent, name, definition, change);
        }
    }

    private hasOutdatedKeys(model: Model, { name, definition, loadedKeys: allLoadedKeys }: RelationObserver): boolean {
        const keys = getParentKeys(model, definition);
        const loadedKeys = allLoadedKeys.get(model);

        if (!loadedKeys) {
            allLoadedKeys.set(model, keys);

            return false;
        }

        if (arrayEquals(loadedKeys, keys)) {
            return false;
        }

        const relatedKeys = model
            .getRelation(name)
            .getLoadedModels()
            .flatMap((related) => getRelatedKeys(related, definition));

        if (keys.length !== relatedKeys.length || keys.some((key) => !relatedKeys.includes(key))) {
            return true;
        }

        allLoadedKeys.set(model, keys);

        return false;
    }
}
