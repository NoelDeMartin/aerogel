import type { Unref } from '@aerogel/core/utils';
import { objectOnly } from '@noeldemartin/utils';

import Service from './Service';
import type { ComputedStateDefinition, ServiceState, ServiceWithState, StateWatchers } from './Service';

export type Replace<
    TOriginal extends Record<string, unknown>,
    TReplacements extends Partial<Record<keyof TOriginal, unknown>>,
> = {
    [K in keyof TOriginal]: TReplacements extends Record<K, infer Replacement> ? Replacement : TOriginal[K];
};

export function defineServiceState<
    State extends ServiceState = ServiceState,
    ComputedState extends ServiceState = {},
    ServiceStorage = Partial<State>,
>(options: {
    name: string;
    initialState: () => State;
    persist?: (keyof State)[];
    watch?: StateWatchers<Service, State>;
    computed?: ComputedStateDefinition<State, ComputedState>;
    serialize?: (state: Partial<State>) => ServiceStorage;
    restore?: (state: ServiceStorage) => Partial<State>;
}): ServiceWithState<State, ComputedState, ServiceStorage> {
    return class extends Service<Unref<State>, ComputedState, ServiceStorage> {
        public static override persist = (options.persist as string[]) ?? [];

        protected override usesStore(): boolean {
            return true;
        }

        protected override getName(): string | null {
            return options.name ?? null;
        }

        protected override getInitialState(): Unref<State> {
            return options.initialState();
        }

        protected override getComputedStateDefinition(): ComputedStateDefinition<Unref<State>, ComputedState> {
            return (options.computed ?? {}) as ComputedStateDefinition<Unref<State>, ComputedState>;
        }

        protected override getStateWatchers(): StateWatchers<Service, Unref<State>> {
            return (options.watch ?? {}) as StateWatchers<Service, Unref<State>>;
        }

        protected override serializePersistedState(state: Partial<State>): ServiceStorage {
            return options.serialize?.(state) ?? (state as ServiceStorage);
        }

        protected override deserializePersistedState(state: ServiceStorage): Partial<State> {
            return options.restore?.(state) ?? (state as Partial<State>);
        }
    } as unknown as ServiceWithState<State, ComputedState, ServiceStorage>;
}

export function replaceExisting<
    TOriginal extends Record<string, unknown>,
    TReplacements extends Partial<Record<keyof TOriginal, unknown>>,
>(original: TOriginal, replacements: TReplacements): Replace<TOriginal, TReplacements> {
    return {
        ...original,
        ...objectOnly(replacements, Object.keys(original)),
    } as Replace<TOriginal, TReplacements>;
}
