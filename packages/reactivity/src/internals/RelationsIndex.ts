import { reportErrorInBackground } from '@aerogel/reactivity/internals/errors';
import {
    containerKey,
    getForeignValueKeys,
    getRelationForeignKey,
    getRelationKeys,
} from '@aerogel/reactivity/internals/relation-dependencies';
import type { ForeignKey } from '@aerogel/reactivity/internals/relation-dependencies';
import { getInstantiableClasses } from '@aerogel/reactivity/internals/relation-observers';
import { yieldToBrowser } from '@aerogel/reactivity/internals/tasks';
import type UpdatedDocuments from '@aerogel/reactivity/internals/UpdatedDocuments';
import { isInstanceOf } from '@noeldemartin/utils';
import type { Model, ModelConstructor, ModelWithUrl, Relation } from 'soukai-bis';
import { toRaw } from 'vue';

export default class RelationsIndex<T extends Model = Model> {
    private modelsByKey = new Map<string, Set<ModelWithUrl<T>>>();
    private modelKeys = new Map<ModelWithUrl<T>, Set<string>>();
    private modelsByRelated = new Map<Model, Set<ModelWithUrl<T>>>();
    private modelRelated = new Map<ModelWithUrl<T>, Set<Model>>();
    private outdatedModels = new Set<ModelWithUrl<T>>();
    private foreignKeys = new Map<string, ForeignKey>();
    private observedClasses = new Map<ModelConstructor, (() => void)[]>();

    public async update(models: ModelWithUrl<T>[], options: { includeContainers: boolean }): Promise<void> {
        const currentModels = new Set(models.map((model) => toRaw(model) as ModelWithUrl<T>));

        for (const model of this.modelKeys.keys()) {
            currentModels.has(model) || this.removeModel(model);
        }

        for (const model of currentModels) {
            if (this.modelKeys.has(model) && !this.outdatedModels.has(model)) {
                continue;
            }

            await yieldToBrowser();

            this.removeModel(model);

            try {
                this.addModel(model, options);
            } catch (error) {
                reportErrorInBackground(error);
            }
        }
    }

    public async findAffectedModels(updatedDocuments: UpdatedDocuments): Promise<Set<ModelWithUrl<T>>> {
        const affectedModels = new Set<ModelWithUrl<T>>();
        const addModels = (keys: Set<string>) =>
            keys.forEach((key) => this.modelsByKey.get(key)?.forEach((model) => affectedModels.add(model)));

        addModels(updatedDocuments.keys);

        for (const foreignKey of this.foreignKeys.values()) {
            addModels(await updatedDocuments.getForeignKeys(foreignKey));
        }

        this.outdatedModels.forEach((model) => affectedModels.add(model));

        return affectedModels;
    }

    public clear(): void {
        this.observedClasses.forEach((stopListeners) => stopListeners.forEach((stop) => stop()));
        this.observedClasses.clear();
        this.modelsByKey.clear();
        this.modelKeys.clear();
        this.modelsByRelated.clear();
        this.modelRelated.clear();
        this.outdatedModels.clear();
        this.foreignKeys.clear();
    }

    private addModel(model: ModelWithUrl<T>, options: { includeContainers: boolean }): void {
        const keys = new Set<string>();
        const relatedModels = new Set<Model>();
        const containerUrl = options.includeContainers && model.getContainerUrl();

        containerUrl && keys.add(containerKey(containerUrl));

        this.collectKeys(model, keys, relatedModels);
        this.modelKeys.set(model, keys);
        this.modelRelated.set(model, relatedModels);

        keys.forEach((key) => this.addToSet(this.modelsByKey, key, model));
        relatedModels.forEach((related) => this.addToSet(this.modelsByRelated, related, model));
    }

    private removeModel(model: ModelWithUrl<T>): void {
        this.modelKeys.get(model)?.forEach((key) => this.removeFromSet(this.modelsByKey, key, model));
        this.modelRelated.get(model)?.forEach((related) => this.removeFromSet(this.modelsByRelated, related, model));
        this.modelKeys.delete(model);
        this.modelRelated.delete(model);
        this.outdatedModels.delete(model);
    }

    private collectKeys(model: Model, keys: Set<string>, visited: Set<Model>): void {
        const rawModel = toRaw(model);

        if (visited.has(rawModel)) {
            return;
        }

        visited.add(rawModel);
        this.observeClass(rawModel.static());

        for (const relationName of Object.keys(rawModel.static().getRelations())) {
            if (!rawModel.isRelationLoaded(relationName)) {
                continue;
            }

            const relation = rawModel.getRelation(relationName);

            getRelationKeys(rawModel, relation).forEach((key) => keys.add(key));
            this.observeForeignKey(rawModel, relation);

            for (const related of relation.getLoadedModels()) {
                this.collectKeys(related, keys, visited);
            }
        }
    }

    private observeForeignKey(model: Model, relation: Relation): void {
        const foreignKey = getRelationForeignKey(model, relation);

        if (!foreignKey) {
            return;
        }

        this.foreignKeys.set(foreignKey.id, foreignKey);

        getInstantiableClasses(foreignKey.relatedClass, relation.polymorphic).forEach((modelClass) =>
            this.observeClass(modelClass),
        );
    }

    private observeClass(modelClass: ModelConstructor): void {
        if (this.observedClasses.has(modelClass)) {
            return;
        }

        this.observedClasses.set(modelClass, [
            modelClass.on('relation-loaded', ({ model }) => this.onModelChanged(model)),
            modelClass.on('modified', ({ model }) => this.onModelChanged(model)),
            modelClass.on('created', ({ model }) => this.onModelSaved(model)),
            modelClass.on('updated', ({ model }) => this.onModelSaved(model)),
        ]);
    }

    private onModelChanged(model: Model): void {
        this.outdateModels(this.modelsByRelated.get(toRaw(model)));
    }

    private onModelSaved(model: Model): void {
        this.onModelChanged(model);
        this.outdateForeignKeyParents(model);
    }

    private outdateForeignKeyParents(related: Model): void {
        for (const foreignKey of this.foreignKeys.values()) {
            if (!isInstanceOf(related, foreignKey.relatedClass)) {
                continue;
            }

            getForeignValueKeys(foreignKey, related).forEach((key) => this.outdateModels(this.modelsByKey.get(key)));
        }
    }

    private outdateModels(models?: Set<ModelWithUrl<T>>): void {
        models?.forEach((model) => this.outdatedModels.add(model));
    }

    private addToSet<K>(map: Map<K, Set<ModelWithUrl<T>>>, key: K, model: ModelWithUrl<T>): void {
        const models = map.get(key);

        models ? models.add(model) : map.set(key, new Set([model]));
    }

    private removeFromSet<K>(map: Map<K, Set<ModelWithUrl<T>>>, key: K, model: ModelWithUrl<T>): void {
        const models = map.get(key);

        models?.delete(model);
        models?.size === 0 && map.delete(key);
    }
}
