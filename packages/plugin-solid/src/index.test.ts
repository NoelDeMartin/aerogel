import { Cache, Errors, Storage, bootServices } from '@aerogel/core';
import User from '@aerogel/plugin-solid/testing/stubs/models/User';
import { refreshTrackedModels, useModels } from '@aerogel/reactivity';
import { after } from '@noeldemartin/utils';
import { IndexedDBEngine, Metadata, getModelSnapshotKey, requireBootedModel, requireEngine } from 'soukai-bis';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createApp } from 'vue';

import solid from './index';

vi.mock('virtual:aerogel-models', () => ({
    default: import.meta.glob('@aerogel/plugin-solid/testing/stubs/models/*', { eager: true }),
}));

describe('Solid plugin', () => {
    it('Initializes models', async () => {
        // Arrange
        const app = createApp({});

        await bootServices(app, { $errors: Errors });

        // Act
        await solid().install(app, {});

        // Assert
        expect(requireBootedModel('Metadata')).toEqual(Metadata);
    });

    it('Initializes models and engine', async () => {
        // Arrange
        const app = createApp({});

        await bootServices(app, { $errors: Errors });

        // Act
        await solid().install(app, {});

        // Assert
        expect(requireBootedModel('User')).toEqual(User);
        expect(requireEngine()).toBeInstanceOf(IndexedDBEngine);
    });

    it('Clears IndexedDB snapshots on clear-cache', async () => {
        // Arrange
        const app = createApp({});

        await bootServices(app, { $errors: Errors });
        await solid().install(app, {});

        const engine = requireEngine() as IndexedDBEngine;

        await engine.clear();

        const user = await User.create({ name: 'Alice', age: 23 });
        const document = await engine.readDocument(user.requireDocumentUrl());
        const snapshotKey = getModelSnapshotKey(User);

        await engine.writeSnapshots(snapshotKey, [{ document, data: [user.serialize({ documentSnapshot: true })] }]);

        const clearSnapshots = vi.spyOn(engine, 'clearSnapshots');

        // Act
        await Cache.clear();

        // Assert
        expect(clearSnapshots).toHaveBeenCalledOnce();
        expect(await engine.readSnapshots(snapshotKey, User.defaultContainerUrl)).toEqual({
            snapshots: {},
            missingDocumentUrls: [user.requireDocumentUrl()],
        });
    });

    it('Does not restore models read while purging storage', async () => {
        // Arrange
        const app = createApp({});

        await bootServices(app, { $errors: Errors });
        await solid().install(app, {});

        const engine = requireEngine() as IndexedDBEngine;
        const clearEngine = engine.clear.bind(engine);

        await engine.clear();
        await User.create({ name: 'Alice', age: 23 });

        const { models: users, loaded, refresh } = useModels(User);

        await vi.waitFor(() => expect(users.value).toHaveLength(1));

        vi.spyOn(engine, 'clear').mockImplementation(async () => {
            await after(0);
            await refresh();
            await clearEngine();
        });

        // Act
        await Storage.purge();

        // Assert
        expect(users.value).toEqual([]);

        await refreshTrackedModels(User);

        expect(users.value).toEqual([]);
        expect(loaded.value).toBe(true);
    });
});
