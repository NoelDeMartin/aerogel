import {
    connect,
    fakeSync,
    invadedLocalFirst,
    modelContainerUrls,
} from '@aerogel/plugin-local-first/services/testing/helpers';
import type { InvadedLocalFirst } from '@aerogel/plugin-local-first/services/testing/helpers';
import Post from '@aerogel/plugin-local-first/testing/stubs/models/Post';
import { Solid } from '@aerogel/plugin-solid';
import { Sync, SyncStatuses } from 'soukai-bis';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { watch } from 'vue';

describe('LocalFirst pause', () => {
    let localFirst: InvadedLocalFirst;

    beforeEach(() => (localFirst = invadedLocalFirst()));

    it('pauses running syncs until synchronizing again', async () => {
        // Arrange
        const { started, finish } = fakeOngoingSync();

        await connect(localFirst);

        const syncing = localFirst.sync();

        await started;

        // Act
        const pausing = localFirst.pauseSync();

        finish();

        await Promise.all([pausing, syncing]);

        // Assert
        expect(localFirst.syncPaused).toBe(true);
        expect(localFirst.status).toEqual(SyncStatuses.Online);

        await localFirst.sync();

        expect(localFirst.syncPaused).toBe(false);
    });

    it('pauses syncs before their job starts', async () => {
        // Arrange
        let resolveTypeIndexes!: () => void;

        fakeSync();

        await connect(localFirst);

        vi.spyOn(Solid.requireInstance(), 'findTypeIndexes').mockReturnValue(
            new Promise((resolve) => {
                resolveTypeIndexes = () => resolve({ publicTypeIndexes: [], privateTypeIndexes: [] });
            }),
        );

        const syncing = localFirst.sync();

        await vi.waitFor(() => expect(Solid.findTypeIndexes).toHaveBeenCalled());

        expect(localFirst.syncJob).toBeNull();

        // Act
        const pausing = localFirst.pauseSync();

        resolveTypeIndexes();

        await Promise.all([pausing, syncing]);

        // Assert
        expect(localFirst.syncPaused).toBe(true);
        expect(localFirst.status).toEqual(SyncStatuses.Online);
    });

    it('pauses when syncs fail before their job starts', async () => {
        // Arrange
        let failTypeIndexes!: () => void;

        fakeSync();

        await connect(localFirst);

        vi.spyOn(Solid.requireInstance(), 'findTypeIndexes').mockReturnValue(
            new Promise((_, reject) => (failTypeIndexes = () => reject(new Error('Sync failed')))),
        );

        const syncing = expect(localFirst.sync()).rejects.toThrow('Sync failed');

        await vi.waitFor(() => expect(Solid.findTypeIndexes).toHaveBeenCalled());

        // Act
        const pausing = localFirst.pauseSync();

        failTypeIndexes();

        await Promise.all([pausing, syncing]);

        // Assert
        expect(localFirst.syncPaused).toBe(true);
    });

    it('does not throw sync errors when pausing', async () => {
        // Arrange
        const { started, finish } = fakeOngoingSync(new Error('Sync failed'));

        await connect(localFirst);

        const syncing = expect(localFirst.sync()).rejects.toThrow('Sync failed');

        await started;

        // Act
        const pausing = localFirst.pauseSync();

        finish();

        await Promise.all([pausing, syncing]);

        // Assert
        expect(localFirst.syncPaused).toBe(true);
        expect(localFirst.syncError).toBeInstanceOf(Error);
    });

    it('pauses syncs between jobs', async () => {
        // Arrange
        let pausing: Promise<void> | undefined;
        const onRun = vi.fn(async () => {
            if (onRun.mock.calls.length > 1) {
                return;
            }

            await Post.create({ title: 'Created while syncing' });

            void localFirst.syncJob?.completed.then(() => (pausing = localFirst.pauseSync()));
        });

        fakeSync({ onRun });

        await connect(localFirst, {
            containerUrls: { Post: modelContainerUrls('https://alice.example/posts/') },
        });

        // Act
        await localFirst.sync();
        await pausing;

        // Assert
        expect(onRun).toHaveBeenCalledTimes(2);
        expect(localFirst.syncPaused).toBe(true);
        expect(localFirst.dirty).toBe(true);
    });

    it('settles after the running sync finishes when pausing', async () => {
        // Arrange
        const { started, finish } = fakeOngoingSync();

        await connect(localFirst);

        const syncing = localFirst.sync();

        await started;

        // Act - Request pause
        const pausing = localFirst.pauseSync();

        // Assert - Request pause
        expect(localFirst.syncPaused).toBe(true);
        expect(localFirst.syncing).toBe(true);

        // Act - Finish running sync
        finish();

        await Promise.all([pausing, syncing]);

        // Assert - Finish running sync
        expect(localFirst.syncing).toBe(false);
    });

    it('is syncing from the moment it is resumed', async () => {
        // Arrange
        const { resolve: resolveProfile } = fakeProfileRefresh();
        const onRun = vi.fn();

        fakeSync({ onRun });

        await connect(localFirst);
        await localFirst.pauseSync();

        const statuses: string[] = [];
        const stopWatching = watch(
            () => localFirst.status,
            (status) => statuses.push(status),
            { flush: 'sync' },
        );

        // Act - Resume
        const syncing = localFirst.sync({ refreshUserProfile: true });

        // Assert - Resume
        expect(localFirst.syncPaused).toBe(false);
        expect(localFirst.syncing).toBe(true);
        expect(onRun).not.toHaveBeenCalled();

        // Act - Update unrelated state and finish
        await Sync.session!.refreshLocalChanges();
        Sync.session!.setOnline(true);
        resolveProfile();

        await syncing;

        stopWatching();

        // Assert - Finish
        expect(onRun).toHaveBeenCalledTimes(1);
        expect(statuses).toEqual([SyncStatuses.Syncing, SyncStatuses.Online]);
    });

    it('pauses syncs while refreshing the user profile', async () => {
        // Arrange
        const { resolve: resolveProfile } = fakeProfileRefresh();
        const onRun = vi.fn();

        fakeSync({ onRun });

        await connect(localFirst);

        const syncing = localFirst.sync({ refreshUserProfile: true });

        // Act - Pause
        await localFirst.pauseSync();

        // Assert - Pause
        expect(localFirst.syncPaused).toBe(true);
        expect(localFirst.status).toEqual(SyncStatuses.Online);

        // Act - Finish refreshing profile
        resolveProfile();

        await syncing;

        // Assert - Finish refreshing profile
        expect(onRun).not.toHaveBeenCalled();
        expect(localFirst.status).toEqual(SyncStatuses.Online);
    });

    it('stops syncing when disconnected while refreshing the user profile', async () => {
        // Arrange
        const { resolve: resolveProfile } = fakeProfileRefresh();
        const onRun = vi.fn();

        fakeSync({ onRun });

        await connect(localFirst);

        const syncing = localFirst.sync({ refreshUserProfile: true });

        // Act - Disconnect
        await localFirst.beforeLogout();

        // Assert - Disconnect
        expect(localFirst.status).toEqual(SyncStatuses.Disconnected);

        // Act - Log in again and finish refreshing profile
        await localFirst.login();

        resolveProfile();

        await syncing;

        // Assert - Log in again and finish refreshing profile
        expect(onRun).not.toHaveBeenCalled();
        expect(localFirst.status).toEqual(SyncStatuses.Online);
    });

    it('does not push local changes until resumed', async () => {
        // Arrange
        fakeSync();

        await connect(localFirst, {
            autoPush: true,
            containerUrls: { Post: modelContainerUrls('https://alice.example/posts/') },
        });

        localFirst.watchSyncSettings();

        const synchronize = vi.spyOn(Sync.session!, 'synchronize');

        vi.useFakeTimers();

        await createPost('Scheduled before pausing');

        // Act
        await localFirst.pauseSync();
        await createPost('Created after pausing');
        await vi.advanceTimersByTimeAsync(1000);

        // Assert
        expect(localFirst.syncPaused).toBe(true);
        expect(localFirst.dirty).toBe(true);
        expect(synchronize).not.toHaveBeenCalled();

        // Act - Resume
        await localFirst.sync();
        await createPost('Created after resuming');
        await vi.advanceTimersByTimeAsync(1000);

        // Assert - Resume
        expect(localFirst.syncPaused).toBe(false);
        expect(synchronize).toHaveBeenCalledTimes(2);
    });

    it('does not poll until resumed', async () => {
        // Arrange
        fakeSync();
        vi.useFakeTimers();

        await connect(localFirst);

        localFirst.watchSyncSettings();

        const pollingInterval = localFirst.pollingMinutes * 60 * 1000;
        const synchronize = vi.spyOn(Sync.session!, 'synchronize');

        // Act
        await localFirst.pauseSync();
        await vi.advanceTimersByTimeAsync(pollingInterval);

        // Assert
        expect(synchronize).not.toHaveBeenCalled();

        // Act - Resume
        await localFirst.sync();
        await vi.advanceTimersByTimeAsync(pollingInterval);

        // Assert - Resume
        expect(synchronize).toHaveBeenCalledTimes(2);
    });

    it('forgets pauses when logging in again', async () => {
        // Arrange
        await connect(localFirst);
        await localFirst.pauseSync();

        // Act
        await localFirst.login();

        // Assert
        expect(localFirst.syncPaused).toBe(false);
    });

    async function createPost(title: string): Promise<void> {
        await Post.create({ title });
        await Sync.session!.refreshLocalChanges();
    }

    function fakeProfileRefresh(): { resolve: () => void } {
        let resolve!: () => void;

        vi.spyOn(Solid.requireInstance(), 'refreshUserProfile').mockReturnValue(
            new Promise<void>((resolvePromise) => (resolve = resolvePromise)),
        );

        return { resolve };
    }

    function fakeOngoingSync(error?: Error): { started: Promise<void>; finish: () => void } {
        let start!: () => void;
        let finish!: () => void;
        const started = new Promise<void>((resolve) => (start = resolve));
        const finished = new Promise<void>((resolve) => (finish = resolve));

        fakeSync({
            error,
            onRun: () => {
                start();

                return finished;
            },
        });

        return { started, finish };
    }
});
