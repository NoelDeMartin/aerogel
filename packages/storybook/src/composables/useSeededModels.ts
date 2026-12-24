import { reactiveModel } from '@aerogel/reactivity';
import { seedModels, type SeedModelsOptions } from '@aerogel/storybook/lib/models';
import type { Model, ModelConstructor } from 'soukai-bis';
import { onMounted, shallowRef, type Ref } from 'vue';

export function useSeededModels<T extends Model>(
    modelClass: ModelConstructor<T>,
    options: SeedModelsOptions = {},
): Readonly<Ref<T[] | null>> {
    const models = shallowRef<T[] | null>(null);

    onMounted(async () => {
        const seededModels = await seedModels(modelClass, options);

        models.value = seededModels.map((model) => reactiveModel(model));
    });

    return models;
}
