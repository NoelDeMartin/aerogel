import { useModels } from '@aerogel/reactivity/composables/useModels';
import type { UseModelsResult, UseModelsState } from '@aerogel/reactivity/composables/useModels';
import type { Model, ModelConstructor, ModelWithUrl } from 'soukai-bis';
import { computed } from 'vue';
import type { ComputedRef, Ref } from 'vue';

export type UseSingletonModelState<T extends Model> =
    | Exclude<UseModelsState<T>, { status: 'success' }>
    | { status: 'success'; model: ModelWithUrl<T> | null };

export interface UseSingletonModelResult<T extends Model> extends Omit<UseModelsResult<T>, 'models' | 'state'> {
    model: Readonly<Ref<ModelWithUrl<T> | null>>;
    state: ComputedRef<UseSingletonModelState<T>>;
}

export function useSingletonModel<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: { includeSoftDeleted?: boolean } = {},
): UseSingletonModelResult<T> {
    const { models, state, ...result } = useModels(modelClass, options);
    const model = computed(() => models.value[0] ?? null);

    return {
        ...result,
        model,
        state: computed(() =>
            state.value.status === 'success' ? { status: 'success', model: model.value } : state.value,
        ),
    };
}
