import { Events, NetworkCache, UI } from '@aerogel/core';
import type { ConflictHandler } from '@aerogel/plugin-local-first/services/LocalFirst';
import { connect, fakeSync, invadedLocalFirst, logIn } from '@aerogel/plugin-local-first/services/testing/helpers';
import type { InvadedLocalFirst } from '@aerogel/plugin-local-first/services/testing/helpers';
import type { FileConflict } from 'soukai-bis';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

describe('LocalFirst files', () => {
    let localFirst: InvadedLocalFirst;

    beforeEach(() => (localFirst = invadedLocalFirst()));

    it('asks how to resolve file conflicts', async () => {
        // Arrange
        const url = 'https://alice.example/posts/image.png';
        const conflict: FileConflict = {
            type: 'file-modified',
            url,
            localFile: { url, containerUrl: 'https://alice.example/posts/' },
            remoteUpdatedAt: new Date(),
        };
        const modal = vi
            .spyOn(UI.requireInstance(), 'modal')
            .mockResolvedValue({ dismissed: false, response: 'keep-remote' } as { dismissed: boolean });

        logIn();

        // Act
        const resolution = await localFirst.resolveConflict(conflict);

        // Assert
        const [component, props] = modal.mock.calls[0] ?? [];

        expect(resolution).toEqual('keep-remote');
        expect(component).toMatchObject({ __name: 'FileConflictModal' });
        expect(props).toMatchObject({ conflict: { type: 'file-modified', url } });
    });

    it('resolves file conflicts with conflict handlers', async () => {
        // Arrange
        const url = 'https://alice.example/posts/image.png';
        const modal = vi.spyOn(UI.requireInstance(), 'modal');
        const handler = vi.fn<ConflictHandler>(async () => 'keep-local' as const);

        logIn();

        localFirst.conflictHandler = handler;

        // Act
        const resolution = await localFirst.resolveConflict({
            type: 'file-deleted-remotely',
            url,
            localFile: { url, containerUrl: 'https://alice.example/posts/' },
            remoteUpdatedAt: null,
        });

        // Assert
        expect(resolution).toEqual('keep-local');
        expect(modal).not.toHaveBeenCalled();
        expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'file-deleted-remotely', url }));
    });

    it('caches pushed files', async () => {
        // Arrange
        const url = 'https://alice.example/posts/image.png';

        fakeSync({ pushedFiles: [{ url, blob: new Blob(['image'], { type: 'image/png' }) }] });

        await connect(localFirst);

        // Act
        await localFirst.sync();

        // Assert
        const cachedResponse = await NetworkCache.get(url);

        expect(await cachedResponse?.text()).toEqual('image');
        expect(cachedResponse?.headers.get('Content-Type')).toEqual('image/png');
    });

    it('forgets cached files updated during sync', async () => {
        // Arrange
        const url = 'https://alice.example/posts/image.png';
        const updatedUrls: string[] = [];

        await NetworkCache.store(url, new Response('stale image'));

        fakeSync({ syncedFileUrls: [url] });

        await connect(localFirst);

        Events.on('solid:file-updated', ({ url: updatedUrl }) => updatedUrls.push(updatedUrl));

        // Act
        await localFirst.sync();

        // Assert
        expect(await NetworkCache.get(url)).toBeNull();
        expect(updatedUrls).toEqual([url]);
    });
});
