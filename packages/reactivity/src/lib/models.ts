import { getReactiveModelState } from '@aerogel/reactivity/internals/reactive-models';
import type { ComputedAttribute, Model } from 'soukai-bis';

type RelationName<T> = {
    [K in keyof T & string]: `related${Capitalize<K>}` extends keyof T ? K : never;
}[keyof T & string];

type ComputedAttributeName<T> = {
    [K in keyof T & string]: T[K] extends ComputedAttribute ? K : never;
}[keyof T & string];

type RelatedModel<T> = NonNullable<T> extends (infer TItem)[] ? TItem : NonNullable<T>;

type PathName<TPath> = TPath extends `${infer TName}.${string}` ? TName : TPath;

type NestedPath<TPath, TName extends string> = TPath extends `${TName}.${infer TNested}` ? TNested : never;

type AlwaysIncludesPath<TLoad, TPath> = TLoad extends readonly [infer TFirst, ...infer TRest]
    ? [TFirst] extends [TPath]
        ? true
        : AlwaysIncludesPath<TRest, TPath>
    : false;

type AlwaysLoadedPath<TLoad extends readonly string[]> = {
    [TPath in TLoad[number]]: false extends AlwaysIncludesPath<TLoad, TPath> ? never : TPath;
}[TLoad[number]];

type ModelWithPaths<T, TPath> = {
    [K in PathName<TPath> & RelationName<T> as NonNullable<T[K]> extends unknown[] ? K : never]: ModelWithPaths<
        RelatedModel<T[K]>,
        NestedPath<TPath, K>
    >[];
} & {
    [K in PathName<TPath> & RelationName<T> as NonNullable<T[K]> extends unknown[] ? never : K]: ModelWithPaths<
        RelatedModel<T[K]>,
        NestedPath<TPath, K>
    > | null;
} & {
    [K in PathName<TPath> & ComputedAttributeName<T>]: T[K] extends ComputedAttribute<infer TValue>
        ? { readonly value: TValue }
        : never;
} & (T extends Model ? T : never);

export type SortableFieldName<T> = {
    [K in keyof T & string]-?: NonNullable<T[K]> extends string | number | boolean | Date ? K : never;
}[keyof T & string];

export type LoadPath<T, TPath> =
    | RelationName<T>
    | ComputedAttributeName<T>
    | (TPath extends `${infer TName}.${infer TNested}`
          ? TName extends RelationName<T>
              ? `${TName}.${LoadPath<RelatedModel<T[TName]>, TNested>}`
              : never
          : never);

export type LoadPaths<T, TLoad extends readonly string[]> = {
    [K in keyof TLoad]: TLoad[K] extends LoadPath<T, TLoad[K]> ? TLoad[K] : LoadPath<T, TLoad[K]>;
};

export type LoadedModel<T, TLoad extends readonly string[]> = ModelWithPaths<T, AlwaysLoadedPath<TLoad>>;

export function reactiveModel<T extends Model>(model: T): T {
    return getReactiveModelState(model).proxy as T;
}
