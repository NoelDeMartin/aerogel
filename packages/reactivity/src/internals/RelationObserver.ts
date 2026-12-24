import type ContainersReader from '@aerogel/reactivity/internals/ContainersReader';
import { reportErrorInBackground } from '@aerogel/reactivity/internals/errors';
import { getOriginalRelatedKeys, getParentKeys, getRelatedKeys } from '@aerogel/reactivity/internals/relation-keys';
import type { RelatedModelChange } from '@aerogel/reactivity/internals/relation-updates';
import { updateRelation } from '@aerogel/reactivity/internals/relation-updates';
import { arrayEquals } from '@noeldemartin/utils';
import type { Model, ModelConstructor, SchemaRelationDefinition } from 'soukai-bis';
import { toRaw } from 'vue';

interface ObservedParent {
    reference: WeakRef<Model>;
    keys: unknown[];
}

export default class RelationObserver {
    public readonly name: string;
    public readonly definition: SchemaRelationDefinition;
    public readonly relatedClasses: ModelConstructor[];
    public readonly containersReader: ContainersReader;
    public readonly loadedKeys = new WeakMap<Model, unknown[]>();
    private observedParents = new WeakMap<Model, ObservedParent>();
    private parentsByKey = new Map<unknown, Set<ObservedParent>>();
    private previousRelatedKeys = new WeakMap<Model, unknown[]>();
    private ongoingChanges = new Map<string | Model, RelatedModelChange>();

    constructor(
        name: string,
        definition: SchemaRelationDefinition,
        relatedClasses: ModelConstructor[],
        containersReader: ContainersReader,
    ) {
        this.name = name;
        this.definition = definition;
        this.relatedClasses = relatedClasses;
        this.containersReader = containersReader;
    }

    public observe(parent: Model): void {
        const keys = getParentKeys(parent, this.definition);
        const observedParent = this.observedParents.get(parent) ?? { reference: new WeakRef(parent), keys: [] };

        if (arrayEquals(observedParent.keys, keys)) {
            return;
        }

        observedParent.keys.forEach((key) => this.forgetParent(key, observedParent));
        observedParent.keys = keys;
        keys.forEach((key) => {
            const keyParents = this.parentsByKey.get(key);

            keyParents ? keyParents.add(observedParent) : this.parentsByKey.set(key, new Set([observedParent]));
        });

        this.observedParents.set(parent, observedParent);
    }

    public listen(): (() => void)[] {
        return this.relatedClasses.flatMap((relatedClass) => [
            relatedClass.on('created', ({ model }) => this.onRelatedChanged({ related: toRaw(model) })),
            relatedClass.on('updated', ({ model }) => this.onRelatedChanged({ related: toRaw(model) })),
            relatedClass.on('deleted', ({ model }) => this.onRelatedChanged({ related: toRaw(model), deleted: true })),
            relatedClass.on('modified', ({ model, field }) => this.onRelatedModified(toRaw(model), field)),
        ]);
    }

    private onRelatedModified(related: Model, field: string): void {
        if (field !== this.definition.options.foreignKey || this.previousRelatedKeys.has(related)) {
            return;
        }

        this.previousRelatedKeys.set(related, getOriginalRelatedKeys(related, this.definition));
    }

    private onRelatedChanged(change: RelatedModelChange): void {
        const keys = [
            ...getRelatedKeys(change.related, this.definition),
            ...(this.previousRelatedKeys.get(change.related) ?? []),
        ];

        this.previousRelatedKeys.delete(change.related);
        this.containersReader.registerChange(change);

        void this.updateParents(new Set(keys.flatMap((key) => this.getParents(key))), change);
    }

    private async updateParents(parents: Set<Model>, change: RelatedModelChange): Promise<void> {
        const key = change.related.url ?? change.related;
        const previousChange = this.ongoingChanges.get(key);

        if (previousChange) {
            previousChange.outdated = true;
        }

        this.ongoingChanges.set(key, change);

        await Promise.all(
            Array.from(parents, (parent) =>
                updateRelation(parent, this.name, this.definition, change).catch((error) =>
                    reportErrorInBackground(error),
                ),
            ),
        );

        this.ongoingChanges.get(key) === change && this.ongoingChanges.delete(key);
    }

    private getParents(key: unknown): Model[] {
        return Array.from(this.parentsByKey.get(key) ?? []).flatMap((observedParent) => {
            const parent = observedParent.reference.deref();

            parent || this.forgetParent(key, observedParent);

            return parent ?? [];
        });
    }

    private forgetParent(key: unknown, observedParent: ObservedParent): void {
        const keyParents = this.parentsByKey.get(key);

        keyParents?.delete(observedParent);
        keyParents?.size === 0 && this.parentsByKey.delete(key);
    }
}
