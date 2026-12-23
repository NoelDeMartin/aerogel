import { useSingletonModel } from '@aerogel/reactivity/composables/useSingletonModel';
import { setReactivityConfig } from '@aerogel/reactivity/lib/config';
import Book from '@aerogel/reactivity/testing/stubs/models/Book';
import Chapter from '@aerogel/reactivity/testing/stubs/models/Chapter';
import { describe, expect, it, vi } from 'vite-plus/test';
import { nextTick, toRaw, watch, watchEffect } from 'vue';

describe('useSingletonModel', () => {
    it('Reacts to relation changes in singleton models', async () => {
        // Arrange
        const chaptersCount: number[] = [];
        const book = await Book.create({ title: 'Lorem ipsum' });

        await Chapter.create({ name: 'Chapter 1', bookUrl: book.url });

        const { model, loading } = useSingletonModel(Book);

        await vi.waitFor(() => expect(loading.value).toBe(false));

        watchEffect(() => chaptersCount.push(model.value?.getRelation('chapters').getLoadedModels().length ?? 0));

        // Act
        await toRaw(model.value)?.loadRelation('chapters');

        // Assert
        await vi.waitFor(() => expect(chaptersCount).toEqual([0, 1]));
    });

    it('Exposes the model in the state', async () => {
        // Arrange
        const states: unknown[] = [];
        const readError = new Error('Read failed');

        setReactivityConfig({ reportError: vi.fn() });
        await Book.create({ title: 'Lorem ipsum' });

        const { model, state, status, refresh } = useSingletonModel(Book);

        watch(
            state,
            (value) =>
                states.push([value.status, value.status === 'success' && value.model?.title, model.value?.title]),
            { immediate: true, flush: 'sync' },
        );

        // Act - Read
        await vi.waitFor(() => expect(status.value).toBe('success'));
        await nextTick();

        // Assert
        expect(states[0]).toEqual(['pending', false, undefined]);
        expect(states.length).toBeGreaterThan(1);
        states.slice(1).forEach((value) => expect(value).toEqual(['success', 'Lorem ipsum', 'Lorem ipsum']));

        // Act - Fail
        vi.spyOn(Book, 'all').mockRejectedValueOnce(readError);

        await refresh();

        // Assert
        expect(state.value).toEqual({ status: 'error', error: readError });
        expect(model.value).toBeNull();
    });
});
