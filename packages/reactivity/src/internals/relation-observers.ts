import ContainersReader from '@aerogel/reactivity/internals/ContainersReader';
import RelationObserver from '@aerogel/reactivity/internals/RelationObserver';
import { Semaphore } from '@noeldemartin/utils';
import { getBootedModels, getRelatedClass, isModelClassOrSubclass } from 'soukai-bis';
import type { ModelConstructor } from 'soukai-bis';

const LOAD_CONCURRENCY = 20;

let observers = new WeakMap<ModelConstructor, Map<string, RelationObserver>>();
let stopListeners: (() => void)[] = [];

export const relationsSemaphore = new Semaphore(LOAD_CONCURRENCY);

export function getInstantiableClasses(relatedClass: ModelConstructor, polymorphic?: boolean): ModelConstructor[] {
    if (!polymorphic) {
        return [relatedClass];
    }

    const subclasses = Array.from(getBootedModels().values()).filter(
        (modelClass) => modelClass !== relatedClass && isModelClassOrSubclass(modelClass, relatedClass),
    );

    return [relatedClass, ...subclasses];
}

export function getRelationObserver(parentClass: ModelConstructor, name: string): RelationObserver {
    const classObservers = observers.get(parentClass) ?? new Map<string, RelationObserver>();
    const existing = classObservers.get(name);

    if (existing) {
        return existing;
    }

    const definition = parentClass.getRelation(name);
    const relatedClass = getRelatedClass(parentClass, definition);
    const observer = new RelationObserver(
        name,
        definition,
        getInstantiableClasses(relatedClass, definition.options.polymorphic),
        new ContainersReader(definition, relationsSemaphore),
    );

    observers.set(parentClass, classObservers.set(name, observer));
    stopListeners.push(...observer.listen());

    return observer;
}

export function resetRelationObservers(): void {
    stopListeners.forEach((stop) => stop());

    observers = new WeakMap();
    stopListeners = [];
}
