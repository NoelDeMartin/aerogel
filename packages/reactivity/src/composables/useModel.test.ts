import { useModel } from '@aerogel/reactivity/composables/useModel';
import { setReactivityConfig } from '@aerogel/reactivity/lib/config';
import { createShelf } from '@aerogel/reactivity/testing/shelves';
import Book from '@aerogel/reactivity/testing/stubs/models/Book';
import Item from '@aerogel/reactivity/testing/stubs/models/Item';
import Post from '@aerogel/reactivity/testing/stubs/models/Post';
import Shelf from '@aerogel/reactivity/testing/stubs/models/Shelf';
import { after } from '@noeldemartin/utils';
import { describe, expect, expectTypeOf, it, vi } from 'vite-plus/test';
import { computed, effectScope, nextTick, shallowRef, toRaw, watchEffect } from 'vue';

describe('useModel', () => {
    it('Reacts to changes in the model', async () => {
        // Arrange
        const shelf = await Shelf.create({ name: 'Fruits' });
        const { model, loaded } = useModel(shelf);
        const names: unknown[] = [];

        watchEffect(() => names.push(model.value.name));

        // Act
        shelf.setAttribute('name', 'Vegetables');
        await nextTick();

        // Assert
        expect(loaded.value).toBe(true);
        expect(toRaw(model.value)).toBe(shelf);
        expect(names).toEqual(['Fruits', 'Vegetables']);
    });

    it('Loads relations', async () => {
        // Arrange
        const shelf = await createShelf('Fruits', ['Apple']);

        // Act
        const { model, status, loading } = useModel(() => shelf, { load: ['items'] });
        const names = computed(() => model.value?.items.map(({ name }) => name).sort());

        // Assert - Loading
        expect(model.value).toBeNull();
        expect(status.value).toBe('pending');
        expect(loading.value).toBe(true);

        // Assert - Loaded
        await vi.waitFor(() => expect(status.value).toBe('success'));

        expect(names.value).toEqual(['Apple']);

        // Act - Create
        const pear = await Item.create({ name: 'Pear', shelfUrl: shelf.url });

        // Assert - Create
        await vi.waitFor(() => expect(names.value).toEqual(['Apple', 'Pear']));

        // Act - Update
        await pear.update({ name: 'Orange' });

        // Assert - Update
        await vi.waitFor(() => expect(names.value).toEqual(['Apple', 'Orange']));
    });

    it('Only types relations as loaded when they are always loaded', async () => {
        // Arrange
        const shelf = await Shelf.create({ name: 'Fruits' });
        const dynamicPaths = ['items'] as 'items'[];
        const uncertainPath = 'items' as 'items' | 'itemCount';

        // Act
        const { model: loadedShelf } = useModel(() => shelf, { load: ['items'] });
        const { model: dynamicShelf } = useModel(() => shelf, { load: dynamicPaths });
        const { model: uncertainShelf } = useModel(() => shelf, { load: [uncertainPath] });

        // Assert
        expectTypeOf(loadedShelf.value).exclude(null).toHaveProperty('items').not.toBeNullable();
        expectTypeOf(dynamicShelf.value).exclude(null).toHaveProperty('items').toBeNullable();
        expectTypeOf(uncertainShelf.value).exclude(null).toHaveProperty('items').toBeNullable();
    });

    it('Loads relations without reading the result', async () => {
        // Arrange
        const fruits = await createShelf('Fruits', ['Apple']);
        const vegetables = await createShelf('Vegetables', ['Carrot']);
        const source = shallowRef(fruits);

        // Act
        useModel(source, { load: ['items'] });

        // Assert
        await vi.waitFor(() => expect(fruits.items).toHaveLength(1));

        // Act - Change
        source.value = vegetables;

        // Assert - Change
        await vi.waitFor(() => expect(vegetables.items).toHaveLength(1));
    });

    it('Stops loading relations after its scope is disposed', async () => {
        // Arrange
        const shelf = await createShelf('Fruits', ['Apple']);
        const scope = effectScope();
        const source = shallowRef<Shelf | null>(null);
        const { model } = scope.run(() => useModel(source, { load: ['items'] }))!;

        scope.stop();

        // Act
        source.value = shelf;

        const disposedModel = model.value;

        await after(50);

        // Assert
        expect(disposedModel).toBeNull();
        expect(shelf.isRelationLoaded('items')).toBe(false);
    });

    it('Changes models', async () => {
        // Arrange
        const fruits = await createShelf('Fruits', ['Apple']);
        const vegetables = await createShelf('Vegetables', ['Carrot']);
        const source = shallowRef<Shelf | null>(null);
        const { model, status, loading } = useModel(source, { load: ['items'] });
        const names = () => model.value?.items.map(({ name }) => name);

        expect(model.value).toBeNull();
        expect(loading.value).toBe(false);

        // Act
        source.value = fruits;

        await vi.waitFor(() => expect(names()).toEqual(['Apple']));

        source.value = vegetables;

        // Assert
        expect(model.value).toBeNull();
        expect(status.value).toBe('pending');

        await vi.waitFor(() => expect(names()).toEqual(['Carrot']));

        // Act - Empty
        source.value = null;

        // Assert - Empty
        expect(model.value).toBeNull();

        // Act - Restore
        source.value = fruits;

        // Assert - Restore
        await vi.waitFor(() => expect(names()).toEqual(['Apple']));
    });

    it('Supports different classes', async () => {
        // Arrange
        const source = shallowRef<Post | Book>(await Post.create({ title: 'Post' }));
        const { model } = useModel(source);

        expect(model.value?.title).toEqual('Post');

        // Act
        source.value = await Book.create({ title: 'Book' });

        // Assert
        expect(model.value?.title).toEqual('Book');
    });

    it('Exposes errors', async () => {
        // Arrange
        const shelf = await createShelf('Fruits', ['Apple']);

        setReactivityConfig({ reportError: vi.fn() });
        vi.spyOn(Item, 'all').mockRejectedValueOnce(new Error('Read failed'));

        // Act
        const { model, status, loading, error, retry } = useModel(shelf, { load: ['items'] });

        // Assert
        await vi.waitFor(() => expect(status.value).toBe('error'));

        expect(model.value).toBeNull();
        expect(error.value).toBeInstanceOf(Error);
        expect(loading.value).toBe(false);

        // Act - Retry
        retry();

        // Assert - Retry
        expect(loading.value).toBe(true);

        await vi.waitFor(() => expect(status.value).toBe('success'));

        expect(loading.value).toBe(false);
        expect(model.value?.items).toHaveLength(1);
    });
});
