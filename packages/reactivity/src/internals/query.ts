import DeclaredRelations from '@aerogel/reactivity/internals/DeclaredRelations';
import type { LoadTree } from '@aerogel/reactivity/internals/DeclaredRelations';
import { trackModel } from '@aerogel/reactivity/internals/reactive-models';
import { untracked } from '@aerogel/reactivity/internals/reactivity';
import RelationsLoader from '@aerogel/reactivity/internals/RelationsLoader';
import { reactiveModel } from '@aerogel/reactivity/lib/models';
import { arrayEquals, arrayFrom, compare, isInstanceOf, isNullable, throttle } from '@noeldemartin/utils';
import type { Model, ModelConstructor } from 'soukai-bis';
import {
    ReactiveEffect,
    computed,
    effectScope,
    getCurrentScope,
    onScopeDispose,
    shallowRef,
    toRaw,
    triggerRef,
} from 'vue';
import type { ComputedRef } from 'vue';

type QueryEvaluation = { loaded: false } | { loaded: true; included: boolean; sortKeys: unknown[] };

interface QueryEntry<T extends Model, TItem> {
    model: T;
    loadedModel: T | null;
    position: number;
    included: boolean;
    sortKeys: unknown[];
    item?: TItem;
    mapped: boolean;
    itemOutdated: boolean;
    evaluation: ReactiveEffect<QueryEvaluation>;
    mapping: ReactiveEffect<TItem> | null;
}

function createDetachedEffect<T>(callback: () => T): ReactiveEffect<T> {
    return effectScope(true).run(() => new ReactiveEffect(callback)) as ReactiveEffect<T>;
}

function compareSortKeys(a: unknown[], b: unknown[]): number {
    const length = Math.max(a.length, b.length);

    for (let index = 0; index < length; index++) {
        const aKey = a[index];
        const bKey = b[index];
        const result =
            isNullable(aKey) || isNullable(bKey)
                ? Number(isNullable(bKey)) - Number(isNullable(aKey))
                : compare(aKey, bKey);

        if (result !== 0) {
            return result;
        }
    }

    return 0;
}

export interface QuerySource<T extends Model> {
    getModels(): T[];
    isLoaded(): boolean;
}

export interface QueryOptions<T extends Model, TItem> {
    modelClass: ModelConstructor<T>;
    source: QuerySource<T>;
    includeSoftDeleted?: boolean;
    load?: LoadTree;
    where?: (model: T) => boolean;
    orderBy?: (model: T) => unknown;
    direction?: 'asc' | 'desc';
    limit?(): number | undefined;
    map?: (model: T) => TItem;
}

export interface QueryResult<TItem> {
    items: TItem[];
    loaded: boolean;
    loading: boolean;
    errors: Error[];
}

export interface Query<TItem> {
    result: ComputedRef<QueryResult<TItem>>;
    items: ComputedRef<TItem[]>;
    hasDeclaredRelations(model: Model): boolean;
    retry(): void;
    waitRelations(): Promise<void>;
}

export function createQuery<T extends Model, TItem = T>(options: QueryOptions<T, TItem>): Query<TItem> {
    type Entry = QueryEntry<T, TItem>;

    const { source, where, orderBy, map } = options;
    const directionSign = options.direction === 'desc' ? -1 : 1;
    const declaredRelations = new DeclaredRelations([options.modelClass], options.load ?? {});
    const hasDeclaredRelations = !declaredRelations.isEmpty();
    const version = shallowRef(null);
    const entries = new Map<unknown, Entry>();
    const outdatedEntries = new Set<Entry>();
    const relationsLoader = new RelationsLoader<Entry>(declaredRelations, onRelationsLoaded);
    const sourceModels = computed(() => source.getModels());
    let includedEntries: Entry[] = [];
    let synchronizedModels: T[] | null = null;
    let outdated = false;
    let inclusionOutdated = false;
    let itemsOutdated = true;
    let currentLimit: number | undefined;
    let settled = false;
    let stopped = false;

    function invalidate(): void {
        if (outdated) {
            return;
        }

        outdated = true;

        triggerRef(version);
    }

    function invalidateUnlessLoading(entry: Entry): void {
        relationsLoader.isLoading(entry) || invalidate();
    }

    function withoutInvalidating(operation: () => void): void {
        outdated = true;

        try {
            operation();
        } finally {
            outdated = false;
        }
    }

    const invalidateLoaded = throttle(invalidate);

    function compareEntries(a: Entry, b: Entry): number {
        return compareSortKeys(a.sortKeys, b.sortKeys) * directionSign || a.position - b.position;
    }

    function evaluate(entry: Entry): QueryEvaluation {
        const model = reactiveModel(entry.model);

        trackModel(model);

        const visible = options.includeSoftDeleted || !model.isSoftDeleted();
        const loaded = !visible || !hasDeclaredRelations || declaredRelations.isLoaded(model);

        if (!loaded) {
            return { loaded: false };
        }

        const included = visible && (!where || !!where(model));

        return { loaded, included, sortKeys: included && orderBy ? arrayFrom(orderBy(model)) : [] };
    }

    function createEntry(model: T, position: number): Entry {
        const entry: Entry = {
            model,
            loadedModel: null,
            position,
            included: false,
            sortKeys: [],
            mapped: false,
            itemOutdated: true,
            evaluation: createDetachedEffect(() => evaluate(entry)),
            mapping: null,
        };

        entry.evaluation.scheduler = () => {
            outdatedEntries.add(entry);

            invalidateUnlessLoading(entry);
        };

        return entry;
    }

    function stopEffects(entry: Entry): void {
        entry.evaluation.stop();
        entry.mapping?.stop();
    }

    function removeEntry(key: unknown, entry: Entry): void {
        entries.delete(key);
        outdatedEntries.delete(entry);
        relationsLoader.forget(entry);
        stopEffects(entry);
    }

    function synchronizeEntries(): void {
        const models = sourceModels.value;

        if (stopped || models === synchronizedModels) {
            return;
        }

        const removedEntries = new Map(entries);

        synchronizedModels = models;

        models.forEach((sourceModel, position) => {
            const model = toRaw(sourceModel);
            const key = model.url ?? model;
            const entry = entries.get(key) ?? createEntry(model, position);

            if (!removedEntries.delete(key) || entry.model !== model) {
                outdatedEntries.add(entry);
            }

            inclusionOutdated ||= entry.position !== position;
            entry.model = model;
            entry.position = position;
            entries.set(key, entry);
        });

        removedEntries.forEach((entry, key) => {
            inclusionOutdated ||= entry.included;

            removeEntry(key, entry);
        });
    }

    function onRelationsLoaded(entry: Entry): void {
        if (stopped) {
            return;
        }

        outdatedEntries.add(entry);

        relationsLoader.hasLoadingEntries() ? invalidateLoaded() : invalidate();
    }

    function updateInclusion(entry: Entry, included: boolean, sortKeys: unknown[]): void {
        if (included === entry.included && compareSortKeys(sortKeys, entry.sortKeys) === 0) {
            return;
        }

        inclusionOutdated = true;
        entry.included = included;
        entry.sortKeys = sortKeys;
    }

    function evaluateEntries(): void {
        for (const entry of outdatedEntries) {
            const evaluation = entry.evaluation.run();

            outdatedEntries.delete(entry);

            if (!evaluation.loaded) {
                relationsLoader.loadOnce(entry);

                if (relationsLoader.hasFailed(entry)) {
                    entry.loadedModel = null;

                    updateInclusion(entry, false, entry.sortKeys);
                }

                continue;
            }

            if (entry.loadedModel !== entry.model) {
                entry.itemOutdated = true;
                entry.loadedModel = entry.model;
            }

            itemsOutdated ||= entry.itemOutdated;

            relationsLoader.clearFailure(entry);

            updateInclusion(entry, evaluation.included, evaluation.sortKeys);
        }

        if (!inclusionOutdated) {
            return;
        }

        includedEntries = Array.from(entries.values())
            .filter((entry) => entry.included)
            .sort(compareEntries);
        inclusionOutdated = false;
        itemsOutdated = true;
    }

    function getItem(entry: Entry): TItem {
        const getModel = () => reactiveModel(entry.loadedModel ?? entry.model);

        if (!map) {
            return getModel() as unknown as TItem;
        }

        if (!entry.mapping) {
            entry.mapping = createDetachedEffect(() => map(getModel()));
            entry.mapping.scheduler = () => {
                entry.itemOutdated = true;
                itemsOutdated = true;

                invalidateUnlessLoading(entry);
            };
        }

        if (entry.itemOutdated && !(entry.mapped && relationsLoader.isLoading(entry))) {
            entry.item = entry.mapping.run();
            entry.mapped = true;
            entry.itemOutdated = false;
        }

        return entry.item as TItem;
    }

    function getItems(limit?: number): TItem[] {
        const visibleEntries = limit === undefined ? includedEntries : includedEntries.slice(0, limit);

        return untracked(() => visibleEntries.map((entry) => getItem(entry)));
    }

    function update(): void {
        withoutInvalidating(() => {
            do {
                synchronizeEntries();
                untracked(() => evaluateEntries());
            } while (outdatedEntries.size > 0);
        });
    }

    const result = computed<QueryResult<TItem>>((previous) => {
        version.value;

        const limit = options.limit?.();
        const isSourceLoaded = source.isLoaded();

        update();

        let items = previous?.items;

        if (!items || itemsOutdated || limit !== currentLimit) {
            const newItems = getItems(limit);

            itemsOutdated = false;
            currentLimit = limit;
            items = items && arrayEquals(items, newItems) ? items : newItems;
        }

        settled =
            isSourceLoaded && (settled || relationsLoader.getLoadingEntries().every((entry) => entry.loadedModel));

        return {
            items,
            loaded: settled,
            loading: relationsLoader.hasLoadingEntries(),
            errors: relationsLoader.getErrors(),
        };
    });

    getCurrentScope() &&
        onScopeDispose(() => {
            stopped = true;

            entries.forEach((entry) => stopEffects(entry));
        });

    return {
        result,
        items: computed(() => result.value.items),
        hasDeclaredRelations: (model) =>
            !isInstanceOf(model, options.modelClass) || declaredRelations.arePresentIn(model),
        retry() {
            if (!relationsLoader.hasFailures()) {
                return;
            }

            relationsLoader.retryFailures();
            invalidate();
        },
        async waitRelations() {
            while (hasDeclaredRelations && !stopped && untracked(() => result.value.loading)) {
                await relationsLoader.waitLoadingEntries();
            }
        },
    };
}
