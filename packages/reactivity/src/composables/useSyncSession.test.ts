import { useSyncSession } from '@aerogel/reactivity/composables/useSyncSession';
import { resetReactiveState } from '@aerogel/reactivity/lib/tracking';
import Post from '@aerogel/reactivity/testing/stubs/models/Post';
import { bootTestingSync, connectTestingSync } from '@aerogel/reactivity/testing/sync';
import { invade } from '@noeldemartin/utils';
import { Sync, SyncStatuses } from 'soukai-bis';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { watchEffect } from 'vue';

describe('useSyncSession', () => {
    beforeEach(() => resetReactiveState());

    it('Follows sync sessions', async () => {
        // Arrange
        const session = useSyncSession();

        // Act
        const syncSession = await connectTestingSync();

        const connected = session.connected;
        const online = session.online;
        const status = session.status;
        const setupPhase = session.setupPhase;

        await syncSession.disconnect();

        // Assert
        expect(connected).toBe(true);
        expect(online).toBe(true);
        expect(status).toBe(SyncStatuses.Online);
        expect(setupPhase).toBe('migrated');
        expect(session.connected).toBe(false);
        expect(session.status).toBe(SyncStatuses.Disconnected);
        expect(session.setupPhase).toBe('migrated');
    });

    it('Follows sources without sessions', async () => {
        // Arrange
        const session = useSyncSession();
        const source = { containerUrl: 'https://bob.example/posts/', models: [Post] };

        await bootTestingSync(Post, { default: 'https://alice.example/posts/' });

        // Act
        await Sync.addSource(source);

        // Assert
        expect(session.connected).toBe(false);
        expect(session.sources).toEqual([source]);
    });

    it('Follows sync failures', async () => {
        // Arrange
        const session = useSyncSession();
        const syncSession = await connectTestingSync();
        const error = new Error('Forbidden');
        let syncingReads = 0;

        watchEffect(
            () => {
                syncingReads++;

                return session.syncing;
            },
            { flush: 'sync' },
        );

        // Act
        await invade(syncSession, ['emit']).emit('onUpdated', {
            failedDocuments: { 'https://alice.example/posts/1': [error] },
            failedFiles: { 'https://bob.example/posts/image.png': [error] },
        });

        // Assert
        expect(session.failedDocuments).toEqual({ 'https://alice.example/posts/1': [error] });
        expect(session.failedFiles).toEqual({ 'https://bob.example/posts/image.png': [error] });
        expect(syncingReads).toBe(1);
    });

    it('Reads sessions connected before using it', async () => {
        // Arrange
        await connectTestingSync();

        // Act
        const session = useSyncSession();

        // Assert
        expect(session.connected).toBe(true);
    });
});
