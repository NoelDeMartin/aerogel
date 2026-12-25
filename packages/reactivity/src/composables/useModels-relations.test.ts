import { useModel } from '@aerogel/reactivity/composables/useModel';
import { useModels } from '@aerogel/reactivity/composables/useModels';
import { setReactivityConfig } from '@aerogel/reactivity/lib/config';
import { getTrackedModels, loadTrackedModels } from '@aerogel/reactivity/lib/tracking';
import { createShelf } from '@aerogel/reactivity/testing/shelves';
import Book from '@aerogel/reactivity/testing/stubs/models/Book';
import Chapter from '@aerogel/reactivity/testing/stubs/models/Chapter';
import Item from '@aerogel/reactivity/testing/stubs/models/Item';
import Post from '@aerogel/reactivity/testing/stubs/models/Post';
import Shelf from '@aerogel/reactivity/testing/stubs/models/Shelf';
import { PromisedValue, after } from '@noeldemartin/utils';
import { ComputedAttributesCache } from 'soukai-bis';
import { describe, expect, it, vi } from 'vite-plus/test';
import { computed, effectScope, ref, watchEffect } from 'vue';

describe('useModels relations', () => {
    it('Loads relations', async () => {
        // Arrange
        await createShelf('Fruits', ['Apple', 'Orange']);
        await createShelf('Empty');

        // Act
        const { models: shelves, loading, loaded } = useModels(Shelf, { load: ['items'] });
        const incomplete: boolean[] = [];

        watchEffect(() => incomplete.push(shelves.value.some((shelf) => !shelf.isRelationLoaded('items'))), {
            flush: 'sync',
        });

        // Assert
        expect(loading.value).toBe(true);

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(loading.value).toBe(false);
        expect(incomplete).not.toContain(true);
        expect(shelves.value.map((shelf) => [shelf.name, shelf.items.map(({ name }) => name).sort()])).toEqual([
            ['Fruits', ['Apple', 'Orange']],
            ['Empty', []],
        ]);
    });

    it('Reacts to changes in related models', async () => {
        // Arrange
        await createShelf('Fruits', ['Apple']);
        await createShelf('Vegetables', ['Carrot']);

        const { models: shelves, loaded } = useModels(Shelf, { load: ['items'] });
        const { models: shelvesWithMeat, loaded: loadedShelvesWithMeat } = useModels(Shelf, {
            load: ['items'],
            where: (shelf) => shelf.items.some(({ name }) => name.includes('Meat')),
            map: (shelf) => shelf.name,
        });
        const contents = computed(() =>
            Object.fromEntries(shelves.value.map((shelf) => [shelf.name, shelf.items.map(({ name }) => name).sort()])),
        );

        await vi.waitFor(() => expect(loaded.value && loadedShelvesWithMeat.value).toBe(true));

        const [fruits, vegetables] = getTrackedModels(Shelf);
        const expectContents = (fruitItems: string[], vegetableItems: string[]) =>
            vi.waitFor(() => expect(contents.value).toEqual({ Fruits: fruitItems, Vegetables: vegetableItems }));

        await expectContents(['Apple'], ['Carrot']);

        // Act - Create through the relation
        const orange = (await fruits?.relatedItems.create({ name: 'Orange' })) as Item;

        // Assert - Create through the relation
        await expectContents(['Apple', 'Orange'], ['Carrot']);

        // Act - Create independently
        await Item.create({ name: 'Pear', shelfUrl: fruits?.url });

        // Assert - Create independently
        await expectContents(['Apple', 'Orange', 'Pear'], ['Carrot']);

        // Act - Update related instance
        await orange.update({ name: 'Orange Meat' });

        // Assert - Update related instance
        await expectContents(['Apple', 'Orange Meat', 'Pear'], ['Carrot']);
        expect(shelvesWithMeat.value).toEqual(['Fruits']);

        // Act - Update other instance
        await (await Item.find(orange.requireUrl()))?.update({ name: 'Tangerine' });

        // Assert - Update other instance
        await expectContents(['Apple', 'Pear', 'Tangerine'], ['Carrot']);
        expect(shelvesWithMeat.value).toEqual([]);

        // Act - Move
        await (await Item.find(orange.requireUrl()))?.update({ shelfUrl: vegetables?.url });

        // Assert - Move
        await expectContents(['Apple', 'Pear'], ['Carrot', 'Tangerine']);

        // Act - Delete related instance
        await fruits?.items?.find(({ name }) => name === 'Pear')?.delete();

        // Assert - Delete related instance
        await expectContents(['Apple'], ['Carrot', 'Tangerine']);

        // Act - Delete other instance
        await (await Item.find(vegetables?.items?.find(({ name }) => name === 'Carrot')?.url as string))?.delete();

        // Assert - Delete other instance
        await expectContents(['Apple'], ['Tangerine']);
    });

    it('Reads related models once for all the models loading them', async () => {
        // Arrange
        for (const name of ['One', 'Two', 'Three']) {
            await createShelf(name, [`${name} item`]);
        }

        await loadTrackedModels(Shelf);

        const readItems = vi.spyOn(Item, 'all');

        // Act
        const { models: shelves, loaded } = useModels(Shelf, { load: ['items'] });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Assert
        expect(shelves.value.map((shelf) => shelf.items.map(({ name }) => name))).toEqual([
            ['One item'],
            ['Two item'],
            ['Three item'],
        ]);
        expect(readItems).toHaveBeenCalledTimes(1);

        // Act - Update related models
        const items = await Item.all();

        readItems.mockClear();

        await items[0]?.update({ name: 'Updated' });
        await Promise.all(['A', 'B'].map((name) => Item.create({ name, shelfUrl: shelves.value[1]?.url })));

        // Assert - Update related models
        await vi.waitFor(() =>
            expect(shelves.value.map((shelf) => shelf.items.map(({ name }) => name).sort())).toEqual([
                ['Updated'],
                ['A', 'B', 'Two item'],
                ['Three item'],
            ]),
        );

        expect(readItems).not.toHaveBeenCalled();
    });

    it('Includes changes in related models received while reading them', async () => {
        // Arrange
        const deferred = new PromisedValue<void>();
        const originalAll = Item.all.bind(Item);
        const origin = await createShelf('Origin', ['Moved', 'Deleted']);
        const target = await createShelf('Target');
        const items = await Item.all();

        await loadTrackedModels(Shelf);

        const readItems = vi.spyOn(Item, 'all').mockImplementation(async (...args) => {
            const models = await originalAll(...args);

            await deferred;

            return models;
        });

        const { models: shelves, loaded } = useModels(Shelf, { load: ['items'] });

        shelves.value;

        await vi.waitFor(() => expect(readItems).toHaveBeenCalled());
        await after(10);

        // Act
        await items.find(({ name }) => name === 'Moved')?.update({ shelfUrl: target.url });
        await items.find(({ name }) => name === 'Deleted')?.delete();
        await Item.create({ name: 'Created', shelfUrl: origin.url });

        deferred.resolve();

        // Assert
        await vi.waitFor(() => expect(loaded.value).toBe(true));
        await vi.waitFor(() =>
            expect(shelves.value.map((shelf) => shelf.items.map(({ name }) => name))).toEqual([['Created'], ['Moved']]),
        );
    });

    it('Ignores related models from other containers', async () => {
        // Arrange
        const shelf = await createShelf('Shelf', ['Item']);
        const { models: shelves, loaded } = useModels(Shelf, { load: ['items'] });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Act
        await Item.createAt('solid://elsewhere/', { name: 'Elsewhere', shelfUrl: shelf.url });
        await after(20);

        // Assert
        expect(shelves.value[0]?.items.map(({ name }) => name)).toEqual(['Item']);
    });

    it('Reacts to changes in relations that belong to the model', async () => {
        // Arrange
        const chapter = await Chapter.create({ name: 'Introduction' });

        await Book.create({ title: 'Book', featuredChapterUrl: chapter.url });
        await Book.create({ title: 'Other book' });

        const { models: books, loaded } = useModels(Book, { load: ['featuredChapter'] });
        const featured = computed(() => books.value.map(({ featuredChapter }) => featuredChapter?.name ?? null));

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(featured.value).toEqual(['Introduction', null]);

        // Act - Update other instance
        await chapter.update({ name: 'Prologue' });

        // Assert - Update other instance
        await vi.waitFor(() => expect(featured.value).toEqual(['Prologue', null]));

        // Act - Change foreign key
        await getTrackedModels(Book)[1]?.update({ featuredChapterUrl: chapter.url });

        // Assert - Change foreign key
        await vi.waitFor(() => expect(featured.value).toEqual(['Prologue', 'Prologue']));

        // Act - Delete
        await chapter.delete();

        // Assert - Delete
        await vi.waitFor(() => expect(featured.value).toEqual([null, null]));
    });

    it('Reacts to changes in nested relations', async () => {
        // Arrange
        const book = await Book.create({ title: 'Book' });
        const first = await Chapter.create({ name: 'First', bookUrl: book.url });

        await book.update({ featuredChapterUrl: first.url });

        const { models: books, loaded } = useModels(Book, {
            load: ['featuredChapter.book.chapters'],
        });
        const chapters = computed(() => books.value[0]?.featuredChapter?.book?.chapters.map(({ name }) => name).sort());

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(chapters.value).toEqual(['First']);

        // Act - Create
        const second = await Chapter.create({ name: 'Second', bookUrl: book.url });

        // Assert - Create
        await vi.waitFor(() => expect(chapters.value).toEqual(['First', 'Second']));

        // Act - Update
        await second.update({ name: 'Last' });

        // Assert - Update
        await vi.waitFor(() => expect(chapters.value).toEqual(['First', 'Last']));

        // Act - Delete
        await second.delete();

        // Assert - Delete
        await vi.waitFor(() => expect(chapters.value).toEqual(['First']));
    });

    it('Reacts to changes in nested models shared with removed models', async () => {
        // Arrange
        const original = await Book.create({ title: 'Original' });
        const chapter = await Chapter.create({ name: 'Shared', bookUrl: original.url });

        await Book.create({ title: 'First', featuredChapterUrl: chapter.url });
        await Book.create({ title: 'Second', featuredChapterUrl: chapter.url });
        await loadTrackedModels(Book);

        const [, first, second] = getTrackedModels(Book);

        await first?.setRelationModels('featuredChapter', chapter);
        await second?.setRelationModels('featuredChapter', chapter);

        const { models: books, loaded } = useModels(Book, { load: ['featuredChapter.book'] });
        const originalTitle = () => books.value.find(({ title }) => title === 'Second')?.featuredChapter?.book?.title;

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Act - Remove
        await first?.delete();

        // Assert - Remove
        await vi.waitFor(() => expect(books.value).toHaveLength(2));

        // Act - Update
        await (await Book.find(original.requireUrl()))?.update({ title: 'Updated' });

        // Assert - Update
        await vi.waitFor(() => expect(originalTitle()).toEqual('Updated'));
    });

    it('Updates mapped values that changed while loading relations', async () => {
        // Arrange
        const original = await Book.create({ title: 'Original' });
        const chapter = await Chapter.create({ name: 'Chapter', bookUrl: original.url });

        await Book.create({ title: 'Featured' });

        const prefix = ref('Old');
        const {
            models: titles,
            loaded,
            refreshing,
        } = useModels(Book, {
            load: ['featuredChapter.book'],
            map: ({ title }) => `${prefix.value} ${title}`,
        });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        const deferred = new PromisedValue<void>();
        const loadRelation = Chapter.prototype.loadRelation;
        const loadRelationSpy = vi.spyOn(Chapter.prototype, 'loadRelation').mockImplementation(async function (
            this: Chapter,
            ...args
        ) {
            await deferred;

            return loadRelation.apply(this, args);
        });

        // Act - Change
        await getTrackedModels(Book)[1]?.update({ featuredChapterUrl: chapter.url });
        await vi.waitFor(() => {
            expect(refreshing.value).toBe(true);
            expect(loadRelationSpy).toHaveBeenCalled();
        });

        prefix.value = 'New';

        // Assert - Change
        expect(titles.value).toEqual(['New Original', 'Old Featured']);

        // Act - Load
        deferred.resolve();

        // Assert - Load
        await vi.waitFor(() => expect(refreshing.value).toBe(false));

        expect(titles.value).toEqual(['New Original', 'New Featured']);
    });

    it('Uses null for empty relations', async () => {
        // Arrange
        await Book.create({ title: 'Book' });

        // Act
        const { models: books, loaded } = useModels(Book, { load: ['featuredChapter'] });
        const featuredChapters = computed<(Chapter | null)[]>(() =>
            books.value.map(({ featuredChapter }) => featuredChapter),
        );

        // Assert
        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(featuredChapters.value).toEqual([null]);
    });

    it.each([
        ['created', (shelf: Shelf) => Item.create({ name: 'Pear', shelfUrl: shelf.url }), ['Apple', 'Pear']],
        ['updated', (_: Shelf, apple?: Item) => apple?.update({ name: 'Orange' }), ['Orange']],
        ['deleted', (_: Shelf, apple?: Item) => apple?.delete(), []],
    ])('Includes related models %s while relations were not in use', async (_, change, expectedNames) => {
        // Arrange
        const scope = effectScope();
        const shelf = await createShelf('Fruits', ['Apple']);
        const [apple] = await Item.all();
        const previousResult = scope.run(() => useModels(Shelf, { load: ['items'] }));

        await vi.waitFor(() => expect(previousResult?.loaded.value).toBe(true));

        scope.stop();

        const readItems = vi.spyOn(Item, 'all');

        // Act
        await change(shelf, apple);

        const { models: shelves } = useModels(Shelf, { load: ['items'] });
        const names = () => shelves.value.flatMap(({ items }) => items.map(({ name }) => name)).sort();

        // Assert
        await vi.waitFor(() => expect(names()).toEqual(expectedNames));

        expect(readItems).not.toHaveBeenCalled();
    });

    it('Saves foreign keys changed in models with loaded relations', async () => {
        // Arrange
        await createShelf('Fruits', ['Apple']);

        const vegetables = await Shelf.create({ name: 'Vegetables' });
        const { models: items } = useModels(Item, { load: ['shelf'] });

        await vi.waitFor(() => expect(items.value).toHaveLength(1));

        // Act
        await items.value[0]?.update({ shelfUrl: vegetables.url });

        // Assert
        await vi.waitFor(() => expect(items.value[0]?.shelf?.name).toEqual('Vegetables'));

        const [freshItem] = await Item.all();

        expect(freshItem?.shelfUrl).toEqual(vegetables.url);
    });

    it('Leaves out related models deleted while updating relations', async () => {
        // Arrange
        await createShelf('Fruits', ['Apple']);

        const { models: shelves, loaded } = useModels(Shelf, { load: ['items'] });
        const names = () => shelves.value.flatMap(({ items }) => items.map(({ name }) => name));

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        const [apple] = await Item.all();

        // Act
        await apple?.update({ name: 'Pear' });
        await apple?.delete();
        await after(50);

        // Assert
        expect(names()).toEqual([]);
    });

    it('Keeps unsaved changes in related models', async () => {
        // Arrange
        await createShelf('Fruits', ['Apple']);

        const { models: shelves, loaded } = useModels(Shelf, { load: ['items'] });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        const [apple] = getTrackedModels(Shelf)[0]?.items ?? [];

        apple?.setAttribute('name', 'Unsaved');

        // Act
        const pear = await Item.create({ name: 'Pear', shelfUrl: shelves.value[0]?.url });
        const names = () => shelves.value[0]?.items.map(({ name }) => name);

        // Assert
        await vi.waitFor(() => expect(names()).toEqual(['Unsaved', 'Pear']));

        await pear.delete();

        await vi.waitFor(() => expect(names()).toEqual(['Unsaved']));

        expect(apple?.isDirty('name')).toBe(true);
    });

    it('Loads computed attributes', async () => {
        // Arrange
        await Post.create({ title: 'Hello World' });
        await Post.create({ title: 'Hi' });

        const { models: titles, loaded } = useModels(Post, {
            load: ['titleLength'],
            where: (post) => post.titleLength.value > 5,
            map: (post) => post.title,
        });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(titles.value).toEqual(['Hello World']);

        // Act
        await getTrackedModels(Post)[1]?.update({ title: 'Hi there' });

        // Assert
        await vi.waitFor(() => expect(titles.value).toEqual(['Hello World', 'Hi there']));
    });

    it('Reacts to computed attributes that depend on related models', async () => {
        // Arrange
        const fruits = new Shelf({ name: 'Fruits' });

        fruits.relatedItems.attach({ name: 'Apple' });

        await fruits.save();
        await fruits.relatedItems.save(fruits.items ?? []);

        const { models: counts, loaded } = useModels(Shelf, {
            load: ['itemCount'],
            map: (shelf) => shelf.itemCount.value,
        });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(counts.value).toEqual([1]);

        // Act
        const [shelf] = getTrackedModels(Shelf);

        await shelf?.loadRelation('items');
        await shelf?.relatedItems.create({ name: 'Pear' });

        // Assert
        await vi.waitFor(() => expect(counts.value).toEqual([2]));
    });

    it('Keeps relations loaded by computed attributes', async () => {
        // Arrange
        await createShelf('Fruits', ['Apple']);
        await ComputedAttributesCache.clear();
        await loadTrackedModels(Shelf);
        await loadTrackedModels(Item);

        const [shelf] = getTrackedModels(Shelf) as [Shelf];
        const [item] = getTrackedModels(Item) as [Item];

        await item.setRelationModels('shelf', shelf);

        const { model: reactiveShelf } = useModel(shelf, { load: ['items'] });
        const { model: reactiveItem } = useModel(item, { load: ['shelf.items'] });
        const itemsCounts = () => [reactiveShelf.value?.items.length, reactiveItem.value?.shelf?.items.length];
        const itemsCountsWhileComputing: unknown[] = [];

        shelf.getComputedAttribute('itemNames').subscribe(() => itemsCountsWhileComputing.push(itemsCounts()));

        // Act
        await shelf.getComputedAttribute('itemNames').updateValue({ refresh: true });

        // Assert
        expect(itemsCountsWhileComputing[0]).toEqual([1, 1]);
        expect(itemsCounts()).toEqual([1, 1]);
    });

    it('Leaves out models with relations that fail to load', async () => {
        // Arrange
        const reportError = vi.fn();

        setReactivityConfig({ reportError });
        await createShelf('Fruits', ['Apple']);
        await createShelf('Vegetables', ['Carrot']);
        await loadTrackedModels(Item);

        const readError = new Error('Read failed');

        vi.spyOn(getTrackedModels(Item)[1] as Item, 'loadRelation').mockRejectedValueOnce(readError);

        // Act
        const { models: items, status, loading, error, refresh } = useModels(Item, { load: ['shelf'] });
        const names = () => items.value.map(({ name }) => name);

        // Assert
        await vi.waitFor(() => expect(status.value).toBe('error'));

        expect(loading.value).toBe(false);
        expect(names()).toEqual(['Apple']);
        expect((error.value as Error).cause).toBe(readError);
        expect(reportError).toHaveBeenCalledExactlyOnceWith(error.value);

        // Act - Retry
        const retry = refresh();

        // Assert - Retry
        expect(loading.value).toBe(true);

        await retry;
        await vi.waitFor(() => expect(status.value).toBe('success'));

        expect(loading.value).toBe(false);
        expect(names()).toEqual(['Apple', 'Carrot']);
        expect(error.value).toBeNull();
    });

    it('Skips loading relations in soft-deleted models', async () => {
        // Arrange
        await createShelf('Fruits', ['Apple']);
        await createShelf('Vegetables', ['Carrot']);
        await loadTrackedModels(Item);

        const [, carrot] = getTrackedModels(Item) as [Item, Item];
        const loadRelation = vi.spyOn(carrot, 'loadRelation');

        vi.spyOn(carrot, 'isSoftDeleted').mockReturnValue(true);

        // Act
        const { models: items, loaded } = useModels(Item, { load: ['shelf'] });

        // Assert
        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(items.value.map(({ name }) => name)).toEqual(['Apple']);
        expect(loadRelation).not.toHaveBeenCalled();
    });

    it('Waits for relations when refreshing', async () => {
        // Arrange
        setReactivityConfig({ reportError: vi.fn() });
        await createShelf('Fruits', ['Apple']);
        await loadTrackedModels(Item);

        const [apple] = getTrackedModels(Item) as [Item];
        const loadRelation = apple.loadRelation.bind(apple);

        vi.spyOn(apple, 'loadRelation')
            .mockRejectedValueOnce(new Error('Read failed'))
            .mockImplementationOnce(async (...args) => {
                await after(100);

                return loadRelation(...args);
            });

        const { models: items, status, error, refresh } = useModels(Item, { load: ['shelf'] });

        await vi.waitFor(() => expect(status.value).toBe('error'));

        // Act
        await refresh();

        // Assert
        expect(status.value).toBe('success');
        expect(error.value).toBeNull();
        expect(items.value.map(({ shelf }) => shelf?.name)).toEqual(['Fruits']);
    });

    it('Stays loaded when new models have to load relations', async () => {
        // Arrange
        await createShelf('Fruits', ['Apple']);

        const { models: shelves, loaded } = useModels(Shelf, { load: ['items'] });
        const statuses: boolean[] = [];

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        watchEffect(() => statuses.push(loaded.value), { flush: 'sync' });

        // Act
        await createShelf('Vegetables', ['Carrot']);
        await vi.waitFor(() => expect(shelves.value).toHaveLength(2));

        // Assert
        expect(statuses).not.toContain(false);
    });

    it('Merges paths with the same relations', async () => {
        // Arrange
        const book = await Book.create({ title: 'Book' });
        const chapter = await Chapter.create({ name: 'First', bookUrl: book.url });

        await book.update({ featuredChapterUrl: chapter.url });

        // Act
        const { models: books, loaded } = useModels(Book, {
            load: ['featuredChapter.book.chapters', 'featuredChapter', 'chapters.book', 'featuredChapter.book'],
        });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Assert
        const [loadedBook] = books.value;

        expect(loadedBook?.featuredChapter?.book?.chapters.map(({ name }) => name)).toEqual(['First']);
        expect(loadedBook?.chapters.map((bookChapter) => bookChapter.book?.title)).toEqual(['Book']);
    });

    it('Rejects unknown relations', () => {
        // @ts-expect-error unknown relation
        expect(() => useModels(Shelf, { load: ['books'] })).toThrow("Can't load 'books'");

        // @ts-expect-error unknown nested relation
        expect(() => useModels(Shelf, { load: ['items.books'] })).toThrow("Can't load 'books'");

        // @ts-expect-error path nested in a computed attribute
        expect(() => useModels(Shelf, { load: ['itemCount.foo'] })).toThrow("Can't load 'itemCount.foo'");
    });
});
