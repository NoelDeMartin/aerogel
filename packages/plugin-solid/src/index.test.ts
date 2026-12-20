import { Cache, Errors, bootServices } from '@aerogel/core';
import User from '@aerogel/plugin-solid/testing/stubs/models/User';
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
});
