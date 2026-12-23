import { computedModel } from '@aerogel/reactivity/composables/computedModel';
import { useModels } from '@aerogel/reactivity/composables/useModels';
import type { UseModelsResult, UseModelsState } from '@aerogel/reactivity/composables/useModels';
import type { Model, ModelConstructor, ModelWithUrl } from 'soukai-bis';
import { computed, toRaw } from 'vue';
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
    const deferredModel = computedModel(() => models.value[0] ?? null);
    const model = computed(() => {
        const currentModel = models.value[0] ?? null;

        return toRaw(deferredModel.value) === toRaw(currentModel) ? deferredModel.value : currentModel;
    });

    return {
        ...result,
        model,
        state: computed(() =>
            state.value.status === 'success' ? { status: 'success', model: model.value } : state.value,
        ),
    };
}
