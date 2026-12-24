import { App, Errors, Events, pullRedirectRoute, rememberRedirectRoute, static404RedirectKey } from '@aerogel/core';
import ExpiredAuthenticator from '@aerogel/plugin-routing/testing/stubs/ExpiredAuthenticator';
import Book from '@aerogel/plugin-routing/testing/stubs/models/Book';
import Chapter from '@aerogel/plugin-routing/testing/stubs/models/Chapter';
import Post from '@aerogel/plugin-routing/testing/stubs/models/Post';
import BindingNotFound from '@aerogel/plugin-routing/utils/BindingNotFound';
import { SolidService, registerAuthenticator } from '@aerogel/plugin-solid';
import { trackModels } from '@aerogel/reactivity';
import { PromisedValue, Storage, noop } from '@noeldemartin/utils';
import { InMemoryEngine, remote, setRemoteEngine } from 'soukai-bis';
import type { SolidEngine } from 'soukai-bis';
import { describe, expect, it, vi } from 'vite-plus/test';
import { computed } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { RouterService } from './Router';
import type { RouteBindings } from './Router';

describe('Router', () => {
    it('resolves model bindings before entering routes', async () => {
        // Arrange
        const post = await Post.create({});
        const slug = post.requireSlug();
        const router = createTestRouter('/posts/:post', { post: Post });

        // Act
        await router.push(`/posts/${slug}`);

        // Assert
        expect((router.routesParams.value[`/posts/${slug}`]?.post as Post | undefined)?.url).toEqual(post.url);
    });

    it('resolves bindings separately for different url queries', async () => {
        // Arrange
        setRemoteEngine(new InMemoryEngine() as unknown as SolidEngine);

        const post = await Post.create({ url: 'local://posts/hello#it' });
        const remotePost = await remote(Post).create({ url: 'https://bob.example/posts/hello#it' });
        const remoteUrl = remotePost.requireUrl();
        const router = createTestRouter('/posts/:post', { post: Post });

        // Act
        await router.push('/posts/hello');
        await router.push({ path: '/posts/hello', query: { url: remoteUrl } });

        // Assert
        expect((router.routesParams.value['/posts/hello']?.post as Post | undefined)?.url).toEqual(post.url);
        expect((router.currentRoute.value?.params?.post as Post | undefined)?.url).toEqual(remoteUrl);
        expect(Object.keys(router.routesParams.value)).toHaveLength(2);
    });

    it('resolves parent bindings before child bindings without calling children twice', async () => {
        // Arrange
        const post = await Post.create({});
        const slug = post.requireSlug();
        const childBinding = vi.fn((childSlug: string, params: { post?: Post }) => ({
            childSlug,
            postUrl: params.post?.url,
        }));
        const router = createTestRouter('/posts/:post/:child', {
            post: Post,
            child: childBinding,
        });

        // Act
        await router.push(`/posts/${slug}/hello`);

        // Assert
        expect(childBinding).toHaveBeenCalledTimes(1);
        expect(childBinding.mock.calls[0]?.[0]).toEqual('hello');
        expect((childBinding.mock.calls[0]?.[1] as { post?: Post })?.post?.url).toEqual(post.url);
        expect(router.routesParams.value[`/posts/${slug}/hello`]?.child).toEqual({
            childSlug: 'hello',
            postUrl: post.url,
        });
    });

    it('skips child bindings when a parent binding is not found', async () => {
        // Arrange
        const childBinding = vi.fn();
        const router = createTestRouter('/posts/:post/:child', {
            post: Post,
            child: childBinding,
        });

        // Act
        await router.push('/posts/missing/hello');

        // Assert
        expect(childBinding).not.toHaveBeenCalled();
        expect(router.routesParams.value['/posts/missing/hello']?.post).toBeInstanceOf(BindingNotFound);
        expect(router.routesParams.value['/posts/missing/hello']?.child).toBeInstanceOf(BindingNotFound);
    });

    it('resolves nested model bindings automatically via parent relations', async () => {
        // Arrange
        trackModels(Book);

        const book = await Book.create({});
        const chapter = await book.relatedChapters.create({});
        const bookSlug = book.requireSlug();
        const chapterSlug = chapter.requireSlug();
        const router = createTestRouter('/books/:book/:chapter', {
            book: Book,
            chapter: Chapter,
        });

        // Act
        await router.push(`/books/${bookSlug}/${chapterSlug}`);

        // Assert
        expect((router.routesParams.value[`/books/${bookSlug}/${chapterSlug}`]?.book as Book | undefined)?.url).toEqual(
            book.url,
        );
        expect(
            (router.routesParams.value[`/books/${bookSlug}/${chapterSlug}`]?.chapter as Chapter | undefined)?.url,
        ).toEqual(chapter.url);
    });

    it('reacts to changes in bound models and their relations', async () => {
        // Arrange
        trackModels(Book);

        const book = await Book.create({});
        const router = createTestRouter('/books/:book', { book: Book });
        const boundBook = computed(() => router.currentRoute.value?.params?.book as Book | undefined);
        const chapterUrls = computed(() => boundBook.value?.chapterUrls.slice());
        const loadedChapterUrls = computed(() => boundBook.value?.chapters?.map(({ url }) => url));

        await router.push(`/books/${book.requireSlug()}`);
        await boundBook.value?.loadRelationIfUnloaded('chapters');

        // Assert
        expect(chapterUrls.value).toEqual([]);
        expect(loadedChapterUrls.value).toEqual([]);

        // Act - Create
        const chapter = await boundBook.value?.relatedChapters.create({});

        // Assert - Create
        expect(chapterUrls.value).toEqual([chapter?.url]);
        expect(loadedChapterUrls.value).toEqual([chapter?.url]);
    });

    it('resolves nested model bindings with a url query for the leaf model', async () => {
        // Arrange
        trackModels(Book);

        const book = await Book.create({});
        const chapter = await book.relatedChapters.create({});
        const bookSlug = book.requireSlug();
        const chapterSlug = chapter.requireSlug();
        const chapterUrl = chapter.requireUrl();
        const router = createTestRouter('/books/:book/:chapter', {
            book: Book,
            chapter: Chapter,
        });

        // Act
        await router.push({ path: `/books/${bookSlug}/${chapterSlug}`, query: { url: chapterUrl } });

        // Assert
        expect((router.currentRoute.value?.params?.book as Book | undefined)?.url).toEqual(book.url);
        expect((router.currentRoute.value?.params?.chapter as Chapter | undefined)?.url).toEqual(chapter.url);
    });

    it('resolves binding-specific url query params before falling back to plain url', async () => {
        // Arrange
        setRemoteEngine(new InMemoryEngine() as unknown as SolidEngine);

        const remoteBook = await remote(Book).create({ url: 'https://bob.example/books/custom-book#it' });
        const remoteChapter = await remoteBook.relatedChapters.create({
            url: 'https://bob.example/books/custom-book/001#it',
        });
        const router = createTestRouter('/books/:my_book/:chapter', {
            my_book: Book,
            chapter: Chapter,
        });

        // Act
        await router.push({
            path: '/books/my-book/001',
            query: {
                myBookUrl: remoteBook.requireUrl(),
                url: remoteChapter.requireUrl(),
            },
        });

        // Assert
        expect((router.currentRoute.value?.params?.my_book as Book | undefined)?.url).toEqual(remoteBook.url);
        expect((router.currentRoute.value?.params?.chapter as Chapter | undefined)?.url).toEqual(remoteChapter.url);
    });

    it('restores remembered redirect route on initial navigation', async () => {
        // Arrange
        rememberRedirectRoute({ path: '/posts/hello', query: { tab: 'info' }, hash: '#top' });
        const router = createTestRouter('/posts/:post', {});

        // Act
        await router.push('/');

        // Assert
        expect(router.currentRoute.value?.path).toBe('/posts/hello');
        expect(router.currentRoute.value?.query).toEqual({ tab: 'info' });
        expect(router.currentRoute.value?.hash).toBe('#top');
        expect(pullRedirectRoute()).toBeNull();
    });

    it('does not consume remembered redirect route when auth failed', async () => {
        // Arrange
        rememberRedirectRoute({ path: '/posts/hello' });
        vi.spyOn(App.requireInstance(), 'service').mockReturnValue({ authFailed: () => true } as never);
        const router = createTestRouter('/posts/:post', {});

        // Act
        await router.push('/');

        // Assert
        expect(router.currentRoute.value?.path).toBe('/');
        expect(pullRedirectRoute()).toEqual({ path: '/posts/hello' });
    });

    it('preserves provider return query params while Solid is booting and restores on auth:login', async () => {
        // Arrange
        rememberRedirectRoute({ path: '/posts/hello', query: { tab: 'info' }, hash: '#top' });
        const solidStub = {
            status: 'unknown',
            booted: new PromisedValue<void>(),
            authFailed: () => false,
        };
        vi.spyOn(App.requireInstance(), 'service').mockReturnValue(solidStub as never);

        const router = createTestRouter('/posts/:post', {});

        await router.launch();

        // Act - Initial navigation while Solid is still booting (unknown)
        await router.push('/?code=123&state=abc');

        // Assert - Query params and stored route are preserved for Solid's redirect handler
        expect(router.currentRoute.value?.path).toBe('/');
        expect(router.currentRoute.value?.query).toEqual({ code: '123', state: 'abc' });

        // Act - Solid finishes connecting and emits auth:login
        solidStub.status = 'connected';
        await Events.emit('auth:login', {} as never);
        await new Promise((resolve) => setTimeout(resolve, 0));

        // Assert - Router now consumes and restores the remembered redirect route
        expect(router.currentRoute.value?.path).toBe('/posts/hello');
        expect(router.currentRoute.value?.query).toEqual({ tab: 'info' });
        expect(router.currentRoute.value?.hash).toBe('#top');
        expect(pullRedirectRoute()).toBeNull();
    });

    it('follows static-404 deep link even when auth failed', async () => {
        // Arrange
        Storage.set(static404RedirectKey(), { path: '/posts/hello', query: { tab: 'info' }, hash: '#top' });
        vi.spyOn(App.requireInstance(), 'service').mockReturnValue({
            status: 'disconnected',
            booted: PromisedValue.from(Promise.resolve()),
            authFailed: () => true,
        } as never);
        const router = createTestRouter('/posts/:post', {});

        // Act
        await router.push('/');

        // Assert
        expect(router.currentRoute.value?.path).toBe('/posts/hello');
        expect(router.currentRoute.value?.query).toEqual({ tab: 'info' });
        expect(router.currentRoute.value?.hash).toBe('#top');
    });

    it.each([
        { disconnectedReason: 'session-expired', path: '/posts/hello' },
        { disconnectedReason: 'login-required', path: '/' },
    ])(
        'opens $path after leaving a deep link and failing with $disconnectedReason',
        async ({ disconnectedReason, path }) => {
            // Arrange
            rememberRedirectRoute({ path: '/posts/hello' });
            vi.spyOn(App.requireInstance(), 'service').mockReturnValue({
                status: 'disconnected',
                disconnectedReason,
                booted: PromisedValue.from(Promise.resolve()),
                authFailed: () => true,
            } as never);
            const router = createTestRouter('/posts/:post', {});

            // Act
            await router.push('/');

            // Assert
            expect(router.currentRoute.value?.path).toBe(path);
        },
    );

    it('restores deep links when the session expires after mounting', async () => {
        // Arrange
        rememberRedirectRoute({ path: '/posts/hello' });
        const solidStub = {
            status: 'unknown',
            disconnectedReason: null as string | null,
            booted: PromisedValue.from(Promise.resolve()),
            sessionRestored: new PromisedValue<void>(),
            authFailed: () => solidStub.status === 'disconnected',
        };
        vi.spyOn(App.requireInstance(), 'service').mockReturnValue(solidStub as never);

        const router = createTestRouter('/posts/:post', {});

        // Act - Mount
        await router.launch();
        await router.push('/');

        // Assert - Mount
        expect(router.currentRoute.value?.path).toBe('/');

        // Act - Expire
        solidStub.status = 'disconnected';
        solidStub.disconnectedReason = 'session-expired';
        solidStub.sessionRestored.resolve();

        // Assert - Expire
        await vi.waitFor(() => expect(router.currentRoute.value?.path).toBe('/posts/hello'));
        expect(pullRedirectRoute()).toBeNull();
    });

    it('opens remote deep links without local copies before mounting', async () => {
        // Arrange
        setRemoteEngine(new InMemoryEngine() as unknown as SolidEngine);

        const remotePost = await remote(Post).create({ url: 'https://bob.example/posts/hello#it' });
        const solid = new SolidService();
        const router = createTestRouter('/posts/:post', { post: Post });

        vi.spyOn(solid as unknown as { prepareEngines: () => void }, 'prepareEngines').mockImplementation(noop);
        vi.spyOn(App.requireInstance(), 'plugin').mockReturnValue({ install: noop });
        vi.spyOn(App.requireInstance(), 'service').mockReturnValue(solid as never);
        vi.stubGlobal('location', new URL('https://app.example'));
        vi.stubGlobal('navigator', { onLine: true });
        registerAuthenticator('default', new ExpiredAuthenticator());
        solid.setState({
            previousSession: {
                profile: { webId: 'https://alice.example/#me' } as never,
                loginUrl: 'https://alice.example',
                authenticator: 'default',
            },
        });
        Errors.booted.resolve();

        // Act
        await solid.launch();
        await router.launch();
        await router.push({ path: '/posts/hello', query: { url: remotePost.requireUrl() } });

        // Assert
        expect(App.isMounted()).toBe(false);
        expect(solid.disconnectedReason).toBe('session-expired');
        expect((router.currentRoute.value?.params?.post as Post | undefined)?.url).toEqual(remotePost.url);
    });

    it('overwrites stale redirect route when reconnecting from another page', async () => {
        // Arrange - Auth previously failed with a stored route
        rememberRedirectRoute({ path: '/posts/old' });
        const solidStub = {
            status: 'disconnected',
            booted: PromisedValue.from(Promise.resolve()),
            authFailed: () => true,
        };
        vi.spyOn(App.requireInstance(), 'service').mockReturnValue(solidStub as never);

        const router = createTestRouter('/posts/:post', {});

        await router.launch();
        await router.push('/');

        // Act - User navigates to another page and initiates reconnect (overwriting stored route)
        rememberRedirectRoute({ path: '/posts/current' });

        solidStub.status = 'connected';
        solidStub.authFailed = () => false;
        await Events.emit('auth:login', {} as never);
        await new Promise((resolve) => setTimeout(resolve, 0));

        // Assert
        expect(router.currentRoute.value?.path).toBe('/posts/current');
        expect(pullRedirectRoute()).toBeNull();
    });

    function createTestRouter(path: string, bindings: RouteBindings): RouterService {
        const router = new RouterService();

        App.ready.resolve();
        router.use(
            createRouter({
                history: createMemoryHistory(),
                routes: [
                    { path: '/', component: { render: noop } },
                    { path, component: { render: noop } },
                ],
            }),
            { bindings },
        );

        return router;
    }
});
