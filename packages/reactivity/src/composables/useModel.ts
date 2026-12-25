import type { UseModelsStatus } from '@aerogel/reactivity/composables/useModels';
import { createQuery } from '@aerogel/reactivity/internals/query';
import type { Query } from '@aerogel/reactivity/internals/query';
import type { LoadPaths, LoadedModel } from '@aerogel/reactivity/lib/models';
import type { Model, ModelConstructor } from 'soukai-bis';
import { computed, effectScope, getCurrentScope, onScopeDispose, toRaw, toValue, watchEffect } from 'vue';
import type { ComputedRef, EffectScope, MaybeRefOrGetter } from 'vue';

export interface UseModelOptions<T extends Model, TLoad extends readonly string[] = []> {
    load?: LoadPaths<T, TLoad>;
}

export interface UseModelResult<T extends Model> {
    model: ComputedRef<T | null>;
    status: ComputedRef<UseModelsStatus>;
    loading: ComputedRef<boolean>;
    loaded: ComputedRef<boolean>;
    error: ComputedRef<unknown>;
    retry(): void;
}

export function useModel<T extends Model>(
    source: MaybeRefOrGetter<T>,
    options?: { load?: undefined },
): UseModelResult<T> & { model: ComputedRef<T> };
export function useModel<T extends Model, const TLoad extends readonly string[] = []>(
    source: MaybeRefOrGetter<T | null | undefined>,
    options?: UseModelOptions<T, TLoad>,
): UseModelResult<LoadedModel<T, TLoad>>;
export function useModel<T extends Model, const TLoad extends readonly string[] = []>(
    source: MaybeRefOrGetter<T | null | undefined>,
    options: UseModelOptions<T, TLoad> = {},
): UseModelResult<LoadedModel<T, TLoad>> {
    let disposed = false;
    let current: { modelClass: ModelConstructor<T>; scope: EffectScope; query: Query<T> } | null = null;
    const rawModel = computed(() => toRaw(toValue(source)) ?? null);

    const query = computed(() => {
        const modelClass = rawModel.value?.static() as ModelConstructor<T> | undefined;

        if (!modelClass || current?.modelClass === modelClass) {
            return current?.query ?? null;
        }

        current?.scope.stop();

        const scope = effectScope(true);
        const newQuery = scope.run(() =>
            createQuery<T>({
                modelClass,
                source: {
                    getModels: () => (rawModel.value ? [rawModel.value] : []),
                    isLoaded: () => !!rawModel.value,
                },
                includeSoftDeleted: true,
                load: options.load,
            }),
        ) as Query<T>;

        current = { modelClass, scope, query: newQuery };
        disposed && scope.stop();

        return newQuery;
    });
    const model = computed(() => query.value?.items.value[0] ?? null);
    const error = computed(() => query.value?.result.value.errors[0] ?? null);
    const status = computed<UseModelsStatus>(() => {
        if (error.value) {
            return 'error';
        }

        return model.value ? 'success' : 'pending';
    });

    options.load && watchEffect(() => query.value?.result.value);

    getCurrentScope() &&
        onScopeDispose(() => {
            disposed = true;
            current?.scope.stop();
        });

    return {
        model: model as ComputedRef<LoadedModel<T, TLoad> | null>,
        status,
        error,
        loaded: computed(() => status.value === 'success'),
        loading: computed(() => status.value !== 'success' && !!query.value?.result.value.loading),
        retry: () => query.value?.retry(),
    };
}
