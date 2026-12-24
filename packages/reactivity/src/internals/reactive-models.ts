import { IS_REACTIVE, IS_SHALLOW, RAW } from '@aerogel/reactivity/internals/flags';
import { isArray, isInstanceOf } from '@noeldemartin/utils';
import { Model } from 'soukai-bis';
import type { ModelConstructor, ModelInstanceEvent } from 'soukai-bis';
import { shallowRef, toRaw, triggerRef } from 'vue';
import type { ShallowRef } from 'vue';

const MODEL_CHANGE_EVENTS: ModelInstanceEvent[] = ['created', 'updated', 'deleted', 'modified', 'relation-loaded'];

interface ReactiveModelState {
    proxy: Model;
    version: ShallowRef<null>;
    relatedModels: Map<string, Model[]>;
    computedAttributes: Map<string, { loading: Promise<void>; loaded: boolean }>;
}

let states = new WeakMap<Model, ReactiveModelState>();
const observedClasses = new Map<ModelConstructor, () => void>();

function observeModelClass(modelClass: ModelConstructor): void {
    if (observedClasses.has(modelClass)) {
        return;
    }

    const stopListeners = MODEL_CHANGE_EVENTS.map((event) => modelClass.on(event, ({ model }) => triggerModel(model)));

    observedClasses.set(modelClass, () => stopListeners.forEach((stop) => stop()));
}

function getReactiveRelatedModels(state: ReactiveModelState, relation: string, models: Model[]): Model[] {
    const previousModels = state.relatedModels.get(relation);
    const isUnchanged =
        previousModels?.length === models.length &&
        previousModels.every((model, index) => toRaw(model) === toRaw(models[index]));

    if (previousModels && isUnchanged) {
        return previousModels;
    }

    const reactiveModels = models.map((model) => getReactiveModelState(model).proxy);

    state.relatedModels.set(relation, reactiveModels);

    return reactiveModels;
}

function createReactiveModelState(rawModel: Model): ReactiveModelState {
    const relations = rawModel.static().getRelations();
    const state: ReactiveModelState = {
        version: shallowRef(null),
        relatedModels: new Map(),
        computedAttributes: new Map(),
        proxy: new Proxy(rawModel, {
            get(target, property, receiver) {
                if (property === RAW) {
                    return target;
                }

                if (property === IS_REACTIVE || property === IS_SHALLOW) {
                    return true;
                }

                state.version.value;

                const value = Reflect.get(target, property, receiver);

                if (typeof property !== 'string' || !Object.hasOwn(relations, property)) {
                    return value;
                }

                if (isArray(value)) {
                    return getReactiveRelatedModels(state, property, value as Model[]);
                }

                return isInstanceOf(value, Model) ? getReactiveModelState(value).proxy : value;
            },
            set(target, property, value, receiver) {
                const result = Reflect.set(target, property, value, receiver);

                if (typeof property === 'string' && !property.startsWith('_')) {
                    triggerRef(state.version);
                }

                return result;
            },
        }),
    };

    observeModelClass(rawModel.static());

    return state;
}

export function getReactiveModelState(model: Model): ReactiveModelState {
    const rawModel = toRaw(model);
    const state = states.get(rawModel) ?? createReactiveModelState(rawModel);

    states.set(rawModel, state);

    return state;
}

export function trackModel(model: Model): void {
    getReactiveModelState(model).version.value;
}

export function triggerModel(model: Model): void {
    const state = states.get(toRaw(model));

    state && triggerRef(state.version);
}

export function isComputedAttributeLoaded(model: Model, name: string): boolean {
    return !!getReactiveModelState(model).computedAttributes.get(name)?.loaded;
}

export function loadReactiveComputedAttribute(model: Model, name: string): Promise<void> {
    const state = getReactiveModelState(model);
    const existing = state.computedAttributes.get(name);

    if (existing) {
        return existing.loading;
    }

    const attribute = toRaw(model).getComputedAttribute(name);
    const computedAttribute = { loaded: attribute.value !== undefined, loading: Promise.resolve() };
    const subscribe = () => {
        let currentValue = attribute.value;

        computedAttribute.loaded = true;

        attribute.subscribe((value) => {
            if (value === currentValue) {
                return;
            }

            currentValue = value;

            triggerRef(state.version);
        });
    };

    state.computedAttributes.set(name, computedAttribute);

    if (computedAttribute.loaded) {
        subscribe();

        return computedAttribute.loading;
    }

    computedAttribute.loading = attribute.updateValue().then(subscribe, (error) => {
        state.computedAttributes.delete(name);

        throw error;
    });

    return computedAttribute.loading;
}

export function resetReactiveModels(): void {
    states = new WeakMap();

    observedClasses.forEach((stopObserving) => stopObserving());
    observedClasses.clear();
}
