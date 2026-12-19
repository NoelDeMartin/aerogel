import ServiceBootError from '@aerogel/core/errors/ServiceBootError';
import { registerService } from '@aerogel/core/services/registry';
import { defineServiceStore } from '@aerogel/core/services/store';
import { appNamespace } from '@aerogel/core/utils/app';
import type { Unref } from '@aerogel/core/utils/vue';
import {
    MagicObject,
    PromisedValue,
    Storage,
    arrayFrom,
    fail,
    isEmpty,
    objectDeepClone,
    objectOnly,
    silenced,
} from '@noeldemartin/utils';
import type { Constructor, Nullable } from '@noeldemartin/utils';
import type { Store } from 'pinia';

export type ServiceState = Record<string, any>; // oxlint-disable-line typescript/no-explicit-any
export type DefaultServiceState = any; // oxlint-disable-line typescript/no-explicit-any
export type ServiceConstructor<T extends Service = Service> = Constructor<T> & typeof Service;

export type ComputedStateDefinition<TState extends ServiceState, TComputedState extends ServiceState> = {
    [K in keyof TComputedState]: (state: Unref<TState>) => TComputedState[K];
} & ThisType<{
    readonly [K in keyof TComputedState]: TComputedState[K];
}>;

export type StateWatchers<TService extends Service, TState extends ServiceState> = {
    [K in keyof TState]?: (this: TService, value: TState[K], oldValue: TState[K]) => unknown;
};

export type ServiceWithState<
    State extends ServiceState = ServiceState,
    ComputedState extends ServiceState = {},
    ServiceStorage = Partial<State>,
> = Constructor<Unref<State>> &
    Constructor<ComputedState> &
    Constructor<Service<Unref<State>, ComputedState, Unref<ServiceStorage>>>;

export default class Service<
    State extends ServiceState = DefaultServiceState,
    ComputedState extends ServiceState = {},
    ServiceStorage = Partial<State>,
> extends MagicObject {
    public static persist: string[] = [];

    protected _name: string;
    private _booted: PromisedValue<void>;
    private _launched = false;
    private _computedStateKeys: Set<keyof State>;
    private _watchers: StateWatchers<Service, State>;
    private _store: Store<string, State, ComputedState, {}> | false;
    private _cleanups: (() => unknown)[] = [];

    constructor() {
        super();

        const getters = this.getComputedStateDefinition();

        this._name = this.getName() ?? new.target.name;
        this._booted = new PromisedValue();
        this._computedStateKeys = new Set(Object.keys(getters));
        this._watchers = this.getStateWatchers();
        this._store =
            this.usesStore() &&
            defineServiceStore(this._name, {
                state: () => this.getInitialState(),

                // oxlint-disable-next-line typescript/no-explicit-any
                getters: getters as any,
            });
    }

    public get booted(): PromisedValue<void> {
        return this._booted;
    }

    public override static<T extends typeof Service>(): T;
    public override static<T extends typeof Service, K extends keyof T>(property: K): T[K];
    public override static<T extends typeof Service, K extends keyof T>(property?: K): T | T[K] {
        return super.static<T, K>(property as K);
    }

    public launch(): Promise<void> {
        if (this._launched) {
            throw new ServiceBootError(this._name, new Error(`Service '${this._name}' has already been launched`));
        }

        const booted = this._booted;
        const handleError = (error: unknown) => booted.reject(new ServiceBootError(this._name, error));

        this._launched = true;

        try {
            this.frameworkBoot()
                .then(() => this.boot())
                .then(() => booted.resolve())
                .catch(handleError);
        } catch (error) {
            handleError(error);
        }

        return booted;
    }

    public hasPersistedState(): boolean {
        return Storage.has(this.storageKey);
    }

    public hasState<P extends keyof State>(property: P): boolean {
        if (!this._store) {
            return false;
        }

        return property in this._store.$state || this._computedStateKeys.has(property);
    }

    public getState(): State;
    public getState<P extends keyof State>(property: P): State[P];
    public getState<P extends keyof State>(property?: P): State | State[P] {
        // oxlint-disable-next-line typescript/no-explicit-any
        const store = this._store as any;

        if (property) {
            return store ? store[property] : (undefined as State[P]);
        }

        return store ? store : ({} as State);
    }

    public setState<P extends keyof State>(property: P, value: State[P]): void;
    public setState(state: Partial<State>): void;
    public setState<P extends keyof State>(stateOrProperty: P | Partial<State>, value?: State[P]): void {
        if (!this._store) {
            return;
        }

        const update = typeof stateOrProperty === 'string' ? { [stateOrProperty]: value } : stateOrProperty;
        const old = objectOnly(this._store.$state as State, Object.keys(update));

        Object.assign(this._store.$state, update);
        this.onStateUpdated(update as Partial<State>, old as Partial<State>);
    }

    public updatePersistedState<T extends keyof State>(key: T): void;
    public updatePersistedState<T extends keyof State>(keys: T[]): void;
    public updatePersistedState<T extends keyof State>(keyOrKeys: T | T[]): void {
        if (!this._store) {
            return;
        }

        const keys = arrayFrom(keyOrKeys) as Array<keyof State>;
        const state = objectOnly(this._store.$state as State, keys);

        if (isEmpty(state)) {
            return;
        }

        this.onPersistentStateUpdated(state);
    }

    public clearPersistedState(): void {
        if (!this.hasPersistedState()) {
            return;
        }

        Storage.remove(this.storageKey);
    }

    protected override __get(property: string): unknown {
        if (this.hasState(property)) {
            return this.getState(property);
        }

        return super.__get(property);
    }

    protected override __set(property: string, value: unknown): void {
        this.setState({ [property]: value } as Partial<State>);
    }

    protected get storageKey(): string {
        return `${appNamespace()}:${this._name}`;
    }

    protected onStateUpdated(update: Partial<State>, old: Partial<State>): void {
        const persisted = objectOnly(update, this.static('persist'));

        if (!isEmpty(persisted)) {
            this.onPersistentStateUpdated(persisted as Partial<State>);
        }

        for (const property in update) {
            const watcher = this._watchers[property] as Nullable<(value: unknown, oldValue: unknown) => unknown>;

            if (!watcher || update[property] === old[property]) {
                continue;
            }

            watcher.call(this, update[property], old[property]);
        }
    }

    protected onPersistentStateUpdated(persisted: Partial<State>): void {
        const storage = Storage.get<ServiceStorage>(this.storageKey);

        if (!storage) {
            return;
        }

        Storage.set(this.storageKey, {
            ...storage,
            ...this.serializePersistedState(objectDeepClone(persisted) as Partial<State>),
        });
    }

    protected usesStore(): boolean {
        return false;
    }

    protected getName(): string | null {
        return null;
    }

    protected getInitialState(): State {
        return {} as State;
    }

    protected getComputedStateDefinition(): ComputedStateDefinition<State, ComputedState> {
        return {} as ComputedStateDefinition<State, ComputedState>;
    }

    protected getStateWatchers(): StateWatchers<Service, State> {
        return {};
    }

    protected serializePersistedState(state: Partial<State>): ServiceStorage {
        return state as ServiceStorage;
    }

    protected deserializePersistedState(state: ServiceStorage): Partial<State> {
        return state as Partial<State>;
    }

    protected async frameworkBoot(): Promise<void> {
        registerService(this);

        this.restorePersistedState();
    }

    protected async boot(): Promise<void> {
        // Placeholder for overrides, don't place any functionality here.
    }

    protected async frameworkDestroy(): Promise<void> {
        await Promise.all(this._cleanups.map((cleanup) => silenced(async () => cleanup())()));

        this._booted.reset();

        this._launched = false;
        this._cleanups = [];
    }

    protected destroy(): void {
        // Placeholder for overrides, don't place any functionality here.
    }

    protected restorePersistedState(): void {
        if (!this.usesStore() || isEmpty(this.static('persist'))) {
            return;
        }

        if (Storage.has(this.storageKey)) {
            const persisted = Storage.require<ServiceStorage>(this.storageKey);
            this.setState(this.deserializePersistedState(persisted));

            return;
        }

        Storage.set(this.storageKey, objectOnly(this.getState(), this.static('persist')));
    }

    protected requireStore(): Store<string, State, ComputedState, {}> {
        if (!this._store) {
            return fail(`Failed getting '${this._name}' store`);
        }

        return this._store;
    }

    protected onDestroy(cleanup: () => unknown): void {
        this._cleanups.push(cleanup);
    }
}
