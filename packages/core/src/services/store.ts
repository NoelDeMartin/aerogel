import { tap } from '@noeldemartin/utils';
import { createPinia, defineStore, setActivePinia } from 'pinia';
import type { DefineStoreOptions, Pinia, StateTree, Store, _GettersTree } from 'pinia';

let _store: Pinia | null = null;
const _serviceStores = new Set<{ $reset(): void }>();

function initializePiniaStore(): Pinia {
    return _store ?? resetPiniaStore();
}

export function resetPiniaStore(): Pinia {
    _serviceStores.clear();

    return tap(createPinia(), (store) => {
        _store = store;

        setActivePinia(store);
    });
}

export function resetServiceStores(): void {
    for (const store of _serviceStores) {
        store.$reset();
    }
}

export function getPiniaStore(): Pinia {
    return _store ?? initializePiniaStore();
}

export function defineServiceStore<Id extends string, S extends StateTree = {}, G extends _GettersTree<S> = {}, A = {}>(
    name: Id,
    options: Omit<DefineStoreOptions<Id, S, G, A>, 'id'>,
): Store<Id, S, G, A> {
    initializePiniaStore();

    const store = defineStore(name, options)();

    _serviceStores.add(store);

    return store;
}
