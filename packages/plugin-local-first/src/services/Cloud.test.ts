import { Errors, Events, UI } from '@aerogel/core';
import type { ConflictHandler } from '@aerogel/plugin-local-first/services/Cloud';
import { CloudStatus } from '@aerogel/plugin-local-first/services/Cloud.state';
import {
    connect,
    fakeSync,
    fakeTypeIndex,
    invadedCloud,
    logIn,
} from '@aerogel/plugin-local-first/services/testing/helpers';
import type { InvadedCloud } from '@aerogel/plugin-local-first/services/testing/helpers';
import Post from '@aerogel/plugin-local-first/testing/stubs/models/Post';
import PostsCollection from '@aerogel/plugin-local-first/testing/stubs/models/PostsCollection';
import { useModels } from '@aerogel/reactivity';
import { SolidDocument } from '@noeldemartin/solid-utils';
import { Sync, isResourceConflict, requireEngine, tracksLocalChanges } from 'soukai-bis';
import type { ModelContainerUrls, ResourceConflict, SyncSource } from 'soukai-bis';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

describe('Cloud', () => {
    let cloud: InvadedCloud;

    beforeEach(() => (cloud = invadedCloud()));

    it('loads registered collections with their depth', async () => {
        // Arrange
        const post = await new Post({ title: 'Nested' }).save({ containerUrl: `${Post.defaultContainerUrl}nested/` });

        await cloud.track(Post, { register: { depth: 1 } });

        // Act
        const { models: posts } = useModels(Post);

        // Assert
        await vi.waitFor(() => expect(posts.value.map((model) => model.url)).toEqual([post.url]));
    });

    it('reads models from saved containers while logged out', async () => {
        // Arrange
        const post = await new Post({ title: 'Saved' }).save({ containerUrl: 'https://alice.example/blog/' });

        cloud.setState({
            setupState: 'completed',
            containerUrls: { Post: modelContainerUrls('https://alice.example/blog/') },
        });

        // Act
        await cloud.track(Post, { register: true });
        await cloud.bootSync();

        // Assert
        const { models: posts } = useModels(Post);

        expect(Post.defaultContainerUrl).toEqual('https://alice.example/blog/');
        await vi.waitFor(() => expect(posts.value.map((model) => model.url)).toEqual([post.url]));
    });

    it('applies saved discovery containers before getting ready', async () => {
        // Arrange
        const defaultContainerUrl = Post.defaultContainerUrl;
        const post = await new Post({ title: 'Saved' }).save({ containerUrl: 'https://alice.example/blog/' });

        cloud.setState({
            setupState: null,
            containerUrls: { Post: modelContainerUrls('https://alice.example/blog/') },
        });

        // Act
        await cloud.track(Post, { register: true });
        await cloud.bootSync();

        // Assert
        const { models: posts } = useModels(Post);

        expect(Post.defaultContainerUrl).toEqual(defaultContainerUrl);
        await vi.waitFor(() => expect(posts.value.map((model) => model.url)).toEqual([post.url]));
    });

    it('does not get ready again when connecting', async () => {
        // Arrange
        const onReady = vi.fn();

        Events.on('cloud:ready', onReady);

        // Act
        await connect(cloud, { setupState: 'completed' });

        // Assert
        expect(cloud.ready).toBe(true);
        expect(onReady).not.toHaveBeenCalled();
    });

    it('gets ready after setup', async () => {
        // Arrange
        const onReady = vi.fn(() => cloud.ready);

        fakeSync();
        Events.on('cloud:ready', onReady);

        await cloud.track(Post, { register: true });
        await Post.create({ title: 'Offline' });
        await connect(cloud, { setupState: null });

        // Act
        await cloud.setup();

        // Assert
        expect(onReady).toHaveBeenCalledOnce();
        expect(onReady).toHaveReturnedWith(true);
        expect(cloud.ready).toBe(true);
        expect(cloud.status).toEqual(CloudStatus.Online);
    });

    it('keeps setup ongoing until synchronized', async () => {
        // Arrange
        const onSetupStarted = vi.fn();
        const onSetupCompleted = vi.fn();

        fakeSync({ error: new Error('Sync failed') });
        Events.on('cloud:setup-started', onSetupStarted);
        Events.on('cloud:setup-completed', onSetupCompleted);

        await cloud.track(Post, { register: true });
        await Post.create({ title: 'Offline' });
        await connect(cloud, { setupState: null });

        // Act
        await cloud.setup({ containerUrls: { Post: 'https://alice.example/my-posts' } });

        // Assert
        expect(cloud.setupOngoing).toBe(true);
        expect(cloud.setupContainerUrls).toEqual({ Post: 'https://alice.example/my-posts/' });
        expect(onSetupStarted).toHaveBeenCalledOnce();
        expect(onSetupCompleted).not.toHaveBeenCalled();

        // Arrange - Retry
        vi.restoreAllMocks();
        fakeSync();

        // Act - Retry
        await cloud.setup();

        // Assert - Retry
        expect(cloud.ready).toBe(true);
        expect(cloud.setupOngoing).toBe(false);
        expect(cloud.setupContainerUrls).toBeNull();
        expect(cloud.containerUrls.Post?.default).toEqual('https://alice.example/my-posts/');
        expect(onSetupStarted).toHaveBeenCalledOnce();
        expect(onSetupCompleted).toHaveBeenCalledOnce();
    });

    it('completes ongoing setup when a subsequent sync succeeds', async () => {
        // Arrange
        const onSetupCompleted = vi.fn();

        fakeSync({ error: new Error('Sync failed') });
        Events.on('cloud:setup-completed', onSetupCompleted);

        await cloud.track(Post, { register: true });
        await Post.create({ title: 'Offline' });
        await connect(cloud, { setupState: null });
        await cloud.setup();

        expect(cloud.ready).toBe(true);
        expect(cloud.setupOngoing).toBe(true);
        expect(onSetupCompleted).not.toHaveBeenCalled();

        // Arrange - Background sync
        vi.restoreAllMocks();
        fakeSync();

        // Act
        await cloud.sync();

        // Assert
        expect(cloud.setupOngoing).toBe(false);
        expect(cloud.setupContainerUrls).toBeNull();
        expect(cloud.setupError).toBeNull();
        expect(onSetupCompleted).toHaveBeenCalledOnce();
    });

    it('keeps setup ongoing until the first sync when connecting without local data', async () => {
        // Arrange
        const onSetupStarted = vi.fn();
        const onSetupCompleted = vi.fn();

        fakeSync({ error: new Error('Sync failed') });
        Events.on('cloud:setup-started', onSetupStarted);
        Events.on('cloud:setup-completed', onSetupCompleted);

        await cloud.track(Post, { register: true });
        await connect(cloud, { setupState: null });

        const setupOngoingWhenConnected = cloud.setupOngoing;

        await cloud.setup();

        const setupOngoingAfterFailedSync = cloud.setupOngoing;

        vi.restoreAllMocks();
        fakeSync();

        // Act
        await cloud.setup();

        // Assert
        expect(setupOngoingWhenConnected).toBe(true);
        expect(setupOngoingAfterFailedSync).toBe(true);
        expect(cloud.ready).toBe(true);
        expect(cloud.setupState).toBe('completed');
        expect(cloud.setupOngoing).toBe(false);
        expect(onSetupStarted).toHaveBeenCalledOnce();
        expect(onSetupCompleted).toHaveBeenCalledOnce();
    });

    it('does not synchronize stopped setups until resumed', async () => {
        // Arrange
        const onRun = vi.fn();

        fakeSync({ onRun });

        await cloud.track(Post, { register: true });
        await connect(cloud, { setupState: 'migrated' });

        cloud.setState({ setupOngoing: true });

        await cloud.stopSetup();

        const statusWhileStopped = cloud.setupStatus;

        // Act
        await cloud.sync();

        const ranWhileStopped = onRun.mock.calls.length;

        await cloud.setup();

        // Assert
        expect(statusWhileStopped).toBe('stopped');
        expect(ranWhileStopped).toBe(0);
        expect(onRun).toHaveBeenCalledOnce();
        expect(cloud.setupOngoing).toBe(false);
        expect(cloud.setupStopped).toBe(false);
    });

    it('synchronizes right after coming back online', async () => {
        // Arrange
        const onRun = vi.fn();

        fakeSync({ onRun });

        await connect(cloud, { setupState: 'completed' });

        Sync.session?.setOnline(false);
        await vi.waitFor(() => expect(cloud.online).toBe(false));

        // Act
        Sync.session?.setOnline(true);
        await cloud.sync();

        // Assert
        expect(onRun).toHaveBeenCalledOnce();
    });

    it('tracks local changes after setup', async () => {
        // Arrange
        fakeSync();

        await cloud.track(Post, { register: true });
        await Post.create({ title: 'Offline' });
        await connect(cloud, { setupState: null });

        const trackedBeforeSetup = tracksLocalChanges(Post);

        // Act
        await cloud.setup();

        // Assert
        expect(trackedBeforeSetup).toBe(false);
        expect(tracksLocalChanges(Post)).toBe(true);
    });

    it('tracks local changes when booting after setup', async () => {
        // Arrange
        cloud.setState({ setupState: 'completed' });

        // Act
        await cloud.track(Post, { register: true });
        await cloud.bootSync();

        // Assert
        expect(tracksLocalChanges(Post)).toBe(true);
    });

    it('counts local changes from the local engine', async () => {
        // Arrange
        Sync.trackLocalChanges(Post);
        cloud.watchLocalChanges();

        // Act
        await Post.create({ title: 'Offline' });

        // Assert
        await vi.waitFor(() => expect(cloud.localChangesCount).toBe(1));
        expect(cloud.dirty).toBe(true);
    });

    it('reads models from containers registered during sync', async () => {
        // Arrange
        fakeSync({ typeIndexes: [fakeTypeIndex([[Post, 'https://alice.example/blog/']])] });

        const post = await new Post({ title: 'Elsewhere' }).save({ containerUrl: 'https://alice.example/blog/' });

        await cloud.track(Post, { register: true });
        await connect(cloud, {
            containerUrls: { Post: modelContainerUrls('https://alice.example/posts/') },
        });

        const { models: posts } = useModels(Post);

        await vi.waitFor(() => expect(posts.value).toEqual([]));

        // Act
        await cloud.sync();

        // Assert
        await vi.waitFor(() => expect(posts.value.map((model) => model.url)).toEqual([post.url]));
    });

    it('configures type index registrations', async () => {
        // Arrange
        const bootSync = vi.spyOn(Sync.requireInstance(), 'boot');

        await cloud.track(Post, { register: { public: true } });
        await cloud.track(PostsCollection, { register: { singleton: true } });

        // Act
        await connect(cloud);

        // Assert
        expect(bootSync).toHaveBeenCalledWith(
            expect.objectContaining({
                models: [
                    {
                        model: Post,
                        files: undefined,
                        registration: { path: undefined, public: true, mode: 'container' },
                    },
                    {
                        model: PostsCollection,
                        files: undefined,
                        registration: { path: undefined, public: undefined, mode: 'instance' },
                    },
                ],
            }),
        );
    });

    it('asks how to resolve deletion conflicts', async () => {
        // Arrange
        logIn();

        await cloud.track(Post, { register: true });

        const resourceConflict = await createResourceConflict();
        const modal = vi
            .spyOn(UI.requireInstance(), 'modal')
            .mockResolvedValue({ dismissed: false, response: 'restore' } as { dismissed: boolean });

        // Act
        const resolution = await cloud.resolveConflict(resourceConflict);

        // Assert
        const [component, props] = modal.mock.calls[0] ?? [];
        const { conflict } = props as { conflict?: ResourceConflict };

        expect(resolution).toEqual('restore');
        expect(component).toMatchObject({ __name: 'ResourceConflictModal' });
        expect(props).toMatchObject({
            conflict: { type: 'resource-deleted-remotely', resourceUrl: resourceConflict.resourceUrl },
        });
        expect(conflict?.model?.url).toEqual(resourceConflict.resourceUrl);
    });

    it('prompts deletion conflicts with conflict handlers', async () => {
        // Arrange
        logIn();

        await cloud.track(Post, { register: true });

        const resourceConflict = await createResourceConflict();
        const modal = vi
            .spyOn(UI.requireInstance(), 'modal')
            .mockResolvedValue({ dismissed: false, response: 'delete' } as { dismissed: boolean });

        cloud.conflictHandler = (conflict) =>
            isResourceConflict(conflict)
                ? {
                      title: 'Post deleted',
                      message: `*${(conflict.model as Post).title}* was deleted on another device.`,
                      restoreText: 'Keep it',
                  }
                : undefined;

        // Act
        const resolution = await cloud.resolveConflict(resourceConflict);

        // Assert
        const [, props] = modal.mock.calls[0] ?? [];

        expect(resolution).toEqual('delete');
        expect(props).toMatchObject({
            prompt: {
                title: 'Post deleted',
                message: '*Hello World* was deleted on another device.',
                restoreText: 'Keep it',
            },
        });
    });

    it('resolves deletion conflicts with conflict handlers', async () => {
        // Arrange
        logIn();

        await cloud.track(Post, { register: true });

        const resourceConflict = await createResourceConflict();
        const modal = vi.spyOn(UI.requireInstance(), 'modal');
        const handler = vi.fn<ConflictHandler>(async () => 'restore' as const);

        cloud.conflictHandler = handler;

        // Act
        const resolution = await cloud.resolveConflict(resourceConflict);

        // Assert
        const [conflict] = handler.mock.calls[0] ?? [];

        expect(resolution).toEqual('restore');
        expect(modal).not.toHaveBeenCalled();
        expect(conflict).toMatchObject({
            type: 'resource-deleted-remotely',
            resourceUrl: resourceConflict.resourceUrl,
        });
        expect((conflict as ResourceConflict | undefined)?.model?.url).toEqual(resourceConflict.resourceUrl);
    });

    it('clears sync state when logging out', async () => {
        // Arrange
        await connect(cloud, {
            containerUrls: { Post: modelContainerUrls('https://alice.example/posts/') },
        });

        // Act
        await cloud.beforeLogout();
        cloud.logout();

        // Assert
        expect(cloud.ready).toBe(false);
        expect(cloud.containerUrls).toEqual({});
        expect(cloud.sources).toEqual([]);
        expect(cloud.status).toEqual(CloudStatus.Disconnected);
        expect(Sync.session).toBeNull();
        expect(Sync.setupCompleted).toBe(false);
        expect(Sync.containerUrls).toEqual({});
        expect(Sync.getDiscoveryUrls(Post)).toEqual([Post.defaultContainerUrl]);
    });

    it('manages sources when disconnected', async () => {
        // Arrange
        const source: SyncSource = { containerUrl: 'https://bob.example/posts/', models: [Post] };
        const post = await new Post({ title: 'Shared' }).save({ containerUrl: source.containerUrl });

        await cloud.bootSync();
        await cloud.addSource(source);

        const addedSources = cloud.sources;
        const isInSource = cloud.isInSource(post.requireUrl());

        // Act
        await cloud.removeSource(source);

        // Assert
        expect(addedSources).toEqual([source]);
        expect(isInSource).toBe(true);
        expect(cloud.sources).toEqual([]);
        await expect(requireEngine().readDocumentIfExists(post.requireDocumentUrl())).resolves.toBeNull();
    });

    it('logs in while previous sessions are disconnecting', async () => {
        // Arrange
        let resumeSync!: () => void;
        let jobStarted!: () => void;
        const syncPaused = new Promise<void>((resolve) => (resumeSync = resolve));
        const syncStarted = new Promise<void>((resolve) => (jobStarted = resolve));

        fakeSync({
            onRun: () => {
                jobStarted();

                return syncPaused;
            },
        });

        await connect(cloud);

        const previousSession = Sync.session;
        const syncing = cloud.sync();

        await syncStarted;

        const disconnected = previousSession?.disconnect();

        // Act
        const loggingIn = cloud.login();

        resumeSync();

        await Promise.all([syncing, disconnected, loggingIn]);

        // Assert
        expect(Sync.session).not.toBe(previousSession);
        expect(Sync.session?.isActive()).toBe(true);
        expect(cloud.status).toEqual(CloudStatus.Online);
    });

    it('clears sync errors when disconnecting', async () => {
        // Arrange
        fakeSync({ error: new Error('Sync failed') });

        await connect(cloud);
        await expect(cloud.sync()).rejects.toThrow('Sync failed');

        // Act
        await Sync.session?.disconnect();

        // Assert
        expect(cloud.syncError).toBeNull();
    });

    it('mirrors sync properties', async () => {
        // Arrange
        const source: SyncSource = { containerUrl: 'https://bob.example/posts/', models: [Post] };

        await connect(cloud);

        // Act
        await cloud.addSource(source);

        // Assert
        await vi.waitFor(() => expect(cloud.sources).toEqual([source]));
    });

    it('serializes sources', () => {
        // Arrange
        const source: SyncSource = { containerUrl: 'https://bob.example/posts/', models: [Post] };

        // Act
        const storage = cloud.serializePersistedState({ sources: [source] });
        const restored = cloud.deserializePersistedState(storage);

        // Assert
        expect(storage).toEqual({ sources: [{ containerUrl: source.containerUrl, modelNames: ['Post'] }] });
        expect(restored).toEqual({ sources: [source] });
    });

    it('drops sources with unknown models when restoring', () => {
        // Arrange
        const report = vi.spyOn(Errors.requireInstance(), 'report').mockResolvedValue();

        // Act
        const restored = cloud.deserializePersistedState({
            sources: [
                { containerUrl: 'https://bob.example/posts/', modelNames: ['Post'] },
                { containerUrl: 'https://carol.example/notes/', modelNames: ['Note'] },
            ],
        });

        // Assert
        expect(restored).toEqual({ sources: [{ containerUrl: 'https://bob.example/posts/', models: [Post] }] });
        expect(report).toHaveBeenCalledWith(
            expect.objectContaining({ message: expect.stringContaining('https://carol.example/notes/') }),
        );
    });

    it('reports registration errors after successful syncs', async () => {
        // Arrange
        const report = vi.spyOn(Errors.requireInstance(), 'report').mockResolvedValue();

        fakeSync({ failedRegistrations: [Post] });

        await connect(cloud);

        // Act
        await cloud.sync();

        // Assert
        expect(report).toHaveBeenCalledWith(
            expect.objectContaining({ message: 'Registration failed' }),
            expect.stringContaining('could not be registered'),
        );
    });

    it('does not report registration errors after failed syncs', async () => {
        // Arrange
        const report = vi.spyOn(Errors.requireInstance(), 'report').mockResolvedValue();

        fakeSync({ failedRegistrations: [Post], error: new Error('Sync failed') });

        await connect(cloud);

        // Act
        await expect(cloud.sync()).rejects.toThrow('Sync failed');

        // Assert
        expect(report).not.toHaveBeenCalled();
    });

    it('defers auto push until deferred sync operations finish', async () => {
        // Arrange
        fakeSync();

        await cloud.track(Post, { register: true });
        await connect(cloud, {
            autoPush: true,
            containerUrls: { Post: modelContainerUrls('https://alice.example/posts/') },
        });

        const synchronize = vi.spyOn(Sync.session!, 'synchronize');

        vi.useFakeTimers();

        // Act
        const result = await cloud.withDeferredSync(async () => {
            await Post.create({ title: 'Deferred' });
            await Sync.session!.refreshLocalChanges();
            await vi.advanceTimersByTimeAsync(1000);

            expect(synchronize).not.toHaveBeenCalled();

            return 'done';
        });

        await vi.advanceTimersByTimeAsync(1000);

        // Assert
        expect(result).toEqual('done');
        expect(synchronize).toHaveBeenCalledOnce();
    });

    it('defers polling syncs until deferred sync operations finish', async () => {
        // Arrange
        fakeSync();

        await connect(cloud);

        const sync = vi.spyOn(cloud, 'sync');

        // Act
        await cloud.withDeferredSync(() => {
            cloud.poll();

            expect(sync).not.toHaveBeenCalled();
        });

        // Assert
        expect(sync).toHaveBeenCalledOnce();
    });

    it('skips deferred polling syncs if polling was disabled', async () => {
        // Arrange
        fakeSync();

        await connect(cloud);

        const sync = vi.spyOn(cloud, 'sync');

        // Act
        await cloud.withDeferredSync(() => {
            cloud.poll();
            cloud.pollingEnabled = false;
        });

        // Assert
        expect(sync).not.toHaveBeenCalled();
    });

    function modelContainerUrls(defaultContainerUrl: string): ModelContainerUrls {
        return { default: defaultContainerUrl, registered: [], unlisted: [], instances: [] };
    }

    async function createResourceConflict(): Promise<ResourceConflict> {
        const post = await Post.create({ title: 'Hello World' });
        const localDocument = await requireEngine().readDocument(post.requireDocumentUrl());

        return {
            type: 'resource-deleted-remotely',
            resourceUrl: post.requireUrl(),
            localDocument,
            remoteDocument: new SolidDocument(localDocument.url, []),
            model: post,
        };
    }
});
