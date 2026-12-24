import { useModels } from '@aerogel/reactivity/composables/useModels';
import { getTrackedModels } from '@aerogel/reactivity/lib/tracking';
import Post from '@aerogel/reactivity/testing/stubs/models/Post';
import Shelf from '@aerogel/reactivity/testing/stubs/models/Shelf';
import User from '@aerogel/reactivity/testing/stubs/models/User';
import { createUsers } from '@aerogel/reactivity/testing/users';
import { describe, expect, it, vi } from 'vite-plus/test';
import { effectScope, nextTick, ref, watchEffect } from 'vue';

describe('useModels queries', () => {
    it('Filters, sorts and limits models', async () => {
        // Arrange
        const limit = ref(2);

        await createUsers({ Alice: 23, Bob: 42, Charlie: 35, Dave: 17 });

        const { models: users, loaded } = useModels(User, {
            where: (user) => user.age >= 18,
            orderBy: 'age',
            direction: 'desc',
            limit,
        });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        const names = () => users.value.map(({ name }) => name);

        // Assert
        expect(names()).toEqual(['Bob', 'Charlie']);

        // Act - Update sorting
        await users.value[0]?.update({ age: 20 });

        // Assert - Update sorting
        expect(names()).toEqual(['Charlie', 'Alice']);

        // Act - Create
        const erin = await User.create({ name: 'Erin', age: 30 });

        // Assert - Create
        expect(names()).toEqual(['Charlie', 'Erin']);

        // Act - Update filter
        await users.value[0]?.update({ age: 10 });

        // Assert - Update filter
        expect(names()).toEqual(['Erin', 'Alice']);

        // Act - Delete
        await erin.delete();

        // Assert - Delete
        expect(names()).toEqual(['Alice', 'Bob']);

        // Act - Update limit
        limit.value = 1;

        // Assert - Update limit
        expect(names()).toEqual(['Alice']);
    });

    it('Sorts by multiple values, leaving empty values at the end in descending order', async () => {
        // Arrange
        await createUsers({ Alice: 23, Bob: 42, Charlie: 23, Dave: 17 });

        // Act
        const { models: users, loaded } = useModels(User, {
            orderBy: (user) => [user.age < 18 ? null : user.age, user.name],
            direction: 'desc',
        });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Assert
        expect(users.value.map(({ name }) => name)).toEqual(['Bob', 'Charlie', 'Alice', 'Dave']);
    });

    it('Sorts by a different number of values in each model', async () => {
        // Arrange
        await createUsers({ Alice: 23, Bob: 23, Charlie: 23, Dave: 17 });

        // Act
        const { models: users, loaded } = useModels(User, {
            orderBy: (user) => (user.name === 'Bob' ? [user.age] : [user.age, user.name]),
        });
        const names = () => users.value.map(({ name }) => name);

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Assert
        expect(names()).toEqual(['Dave', 'Bob', 'Alice', 'Charlie']);
    });

    it('Rejects sorting by fields that are not sortable', () => {
        useModels(User, { orderBy: 'createdAt' });

        // @ts-expect-error computed attribute
        useModels(Post, { orderBy: 'titleLength' });

        // @ts-expect-error relation
        useModels(Shelf, { orderBy: 'items' });
    });

    it('Removes deleted models after recovering from errors', async () => {
        // Arrange
        const failing = ref(false);

        await createUsers({ Alice: 23, Bob: 42 });

        // Act
        const { models: users } = useModels(User, {
            where: () => {
                if (failing.value) {
                    throw new Error('Filter failed');
                }

                return true;
            },
        });
        const names = () => users.value.map(({ name }) => name);

        // Assert
        await vi.waitFor(() => expect(names()).toEqual(['Alice', 'Bob']));

        // Act - Fail
        failing.value = true;

        await getTrackedModels(User)[0]?.delete();

        // Assert - Fail
        expect(names).toThrow('Filter failed');

        // Act - Recover
        failing.value = false;

        // Assert - Recover
        expect(names()).toEqual(['Bob']);
    });

    it('Evaluates only the models that change', async () => {
        // Arrange
        const minAge = ref(18);
        const where = vi.fn((user: User) => user.age >= minAge.value);
        const map = vi.fn((user: User) => ({ label: `${user.name} (${user.age})` }));
        const effect = vi.fn();

        await createUsers({ Alice: 23, Bob: 42, Charlie: 35, Dave: 17 });

        const { models: labels, loaded } = useModels(User, { where, map });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        watchEffect(() => effect(labels.value.map(({ label }) => label)));

        const [alice, , , dave] = getTrackedModels(User);
        const bobLabel = labels.value[1];

        vi.clearAllMocks();

        // Act - Update a visible model
        await alice?.update({ age: 24 });
        await nextTick();

        // Assert - Update a visible model
        expect(new Set(where.mock.calls.map(([user]) => user.name))).toEqual(new Set(['Alice']));
        expect(new Set(map.mock.calls.map(([user]) => user.name))).toEqual(new Set(['Alice']));
        expect(effect).toHaveBeenLastCalledWith(['Alice (24)', 'Bob (42)', 'Charlie (35)']);
        expect(labels.value[1]).toBe(bobLabel);

        // Act - Update a filtered model
        vi.clearAllMocks();

        await dave?.update({ age: 16 });
        await nextTick();

        // Assert - Update a filtered model
        expect(new Set(where.mock.calls.map(([user]) => user.name))).toEqual(new Set(['Dave']));
        expect(map).not.toHaveBeenCalled();
        expect(effect).not.toHaveBeenCalled();

        // Act - Update a ref used in the filter
        vi.clearAllMocks();

        minAge.value = 40;
        await nextTick();

        // Assert - Update a ref used in the filter
        expect(where).toHaveBeenCalledTimes(4);
        expect(map).not.toHaveBeenCalled();
        expect(effect).toHaveBeenCalledExactlyOnceWith(['Bob (42)']);
    });

    it('Reacts to unsaved changes', async () => {
        // Arrange
        await createUsers({ Alice: 23 });

        const { models: users, loaded } = useModels(User);
        const ages: unknown[] = [];

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        watchEffect(() => ages.push(users.value[0]?.age));

        // Act
        getTrackedModels(User)[0]?.setAttribute('age', 24);
        await nextTick();

        // Assert
        expect(ages).toEqual([23, 24]);
    });

    it('Filters specified urls', async () => {
        // Arrange
        const [alice, bob, charlie] = await createUsers({ Alice: 23, Bob: 42, Charlie: 35 });
        const only = ref([bob?.url as string, alice?.url as string]);
        const { models: names, loaded } = useModels(User, {
            only,
            where: (user) => user.age > 30,
            map: (user) => user.name,
        });

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        expect(names.value).toEqual(['Bob']);

        // Act
        only.value = [charlie?.url as string, bob?.url as string];

        // Assert
        await vi.waitFor(() => expect(names.value).toEqual(['Charlie', 'Bob']));
    });

    it('Keeps working after the scope where models were first read is disposed', async () => {
        // Arrange
        await createUsers({ Alice: 23 });

        const { models: users, loaded } = useModels(User, { where: ({ age }) => age > 18 });
        const scope = effectScope();

        await vi.waitFor(() => expect(loaded.value).toBe(true));

        // Act
        scope.run(() => watchEffect(() => users.value));
        scope.stop();

        await getTrackedModels(User)[0]?.update({ age: 10 });

        // Assert
        expect(users.value).toEqual([]);
    });

    it('Stops evaluating models when its scope is disposed', async () => {
        // Arrange
        const where = vi.fn(() => true);
        const scope = effectScope();
        const { models: users, loaded } = scope.run(() => useModels(User, { where })) as ReturnType<
            typeof useModels<User>
        >;

        await createUsers({ Alice: 23 });
        await vi.waitFor(() => expect(loaded.value && users.value.length).toBe(1));

        where.mockClear();

        // Act
        scope.stop();

        await getTrackedModels(User)[0]?.update({ age: 10 });
        await createUsers({ Bob: 42 });

        users.value;

        // Assert
        expect(where).not.toHaveBeenCalled();
    });
});
