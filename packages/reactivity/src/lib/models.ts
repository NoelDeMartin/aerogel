import { getReactiveModelState } from '@aerogel/reactivity/internals/reactive-models';
import type { ComputedAttribute, Model } from 'soukai-bis';

type RelationName<T> = {
    [K in keyof T & string]: `related${Capitalize<K>}` extends keyof T ? K : never;
}[keyof T & string];

type ComputedAttributeName<T> = {
    [K in keyof T & string]: T[K] extends ComputedAttribute ? K : never;
}[keyof T & string];

type LoadedName<TLoad> = {
    [K in keyof TLoad]-?: undefined extends TLoad[K] ? never : K;
}[keyof TLoad];

type RelatedModel<T> = NonNullable<T> extends (infer TItem)[] ? TItem : NonNullable<T>;

export type SortableFieldName<T> = {
    [K in keyof T & string]-?: NonNullable<T[K]> extends string | number | boolean | Date ? K : never;
}[keyof T & string];

export type LoadOptions<T> = {
    [K in RelationName<T>]?: true | LoadOptions<RelatedModel<T[K]>>;
} & {
    [K in ComputedAttributeName<T>]?: true;
};

export type StrictLoadOptions<T, TLoad> = {
    [K in keyof TLoad]: K extends RelationName<T>
        ? TLoad[K] extends true
            ? true
            : StrictLoadOptions<RelatedModel<T[K]>, TLoad[K]>
        : K extends ComputedAttributeName<T>
          ? true
          : never;
};

export type LoadedModel<T, TLoad> = {
    [K in LoadedName<TLoad> & RelationName<T> as NonNullable<T[K]> extends unknown[] ? K : never]: LoadedModel<
        RelatedModel<T[K]>,
        TLoad[K]
    >[];
} & {
    [K in LoadedName<TLoad> & RelationName<T> as NonNullable<T[K]> extends unknown[] ? never : K]: LoadedModel<
        RelatedModel<T[K]>,
        TLoad[K]
    > | null;
} & {
    [K in LoadedName<TLoad> & ComputedAttributeName<T>]: T[K] extends ComputedAttribute<infer TValue>
        ? { readonly value: TValue }
        : never;
} & (T extends Model ? T : never);

export function reactiveModel<T extends Model>(model: T): T {
    return getReactiveModelState(model).proxy as T;
}
