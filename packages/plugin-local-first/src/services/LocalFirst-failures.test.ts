import { Errors, Events } from '@aerogel/core';
import { connect, fakeSync, invadedLocalFirst } from '@aerogel/plugin-local-first/services/testing/helpers';
import type { InvadedLocalFirst } from '@aerogel/plugin-local-first/services/testing/helpers';
import { Sync, SyncStatuses } from 'soukai-bis';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type { MockInstance } from 'vite-plus/test';

describe('LocalFirst failures', () => {
    let localFirst: InvadedLocalFirst;
    let report: MockInstance<typeof Errors.report>;

    beforeEach(() => {
        localFirst = invadedLocalFirst();
        report = vi.spyOn(Errors.requireInstance(), 'report').mockResolvedValue();
    });

    it('reports failed documents and files after successful syncs', async () => {
        // Arrange
        const documentUrl = 'https://alice.example/posts/1';
        const fileUrl = 'https://bob.example/posts/image.png';
        const documentError = new Error('Forbidden');
        const fileError = new Error('Too large');
        const documentListener = vi.fn();
        const fileListener = vi.fn();

        fakeSync({
            failedDocuments: [{ url: documentUrl, error: documentError, isExternal: false }],
            failedFiles: [{ url: fileUrl, error: fileError, isExternal: true }],
        });
        Events.on('sync:document-failed', documentListener);
        Events.on('sync:file-failed', fileListener);

        await connect(localFirst);

        // Act
        await localFirst.sync();

        // Assert
        expect(documentListener).toHaveBeenCalledWith({ url: documentUrl, error: documentError, isExternal: false });
        expect(fileListener).toHaveBeenCalledWith({ url: fileUrl, error: fileError, isExternal: true });
        expect(localFirst.failedDocuments).toEqual({ [documentUrl]: [documentError] });
        expect(localFirst.failedFiles).toEqual({ [fileUrl]: [fileError] });
        expect(report).toHaveBeenCalledOnce();
        expect(report).toHaveBeenCalledWith(
            expect.objectContaining({
                message: [
                    'The following document failed to sync:',
                    '',
                    `- ${documentUrl}`,
                    '',
                    'The following file failed to sync:',
                    '',
                    `- ${fileUrl}`,
                ].join('\n'),
                cause: expect.objectContaining({ errors: [documentError, fileError] }),
            }),
            'Some data could not be synced',
        );
    });

    it('reports a single failed document with its error as the cause', async () => {
        // Arrange
        const documentUrl = 'https://alice.example/posts/1';
        const error = new Error('Forbidden');

        fakeSync({ failedDocuments: [{ url: documentUrl, error, isExternal: false }] });

        await connect(localFirst);

        // Act
        await localFirst.sync();

        // Assert
        expect(report).toHaveBeenCalledWith(
            expect.objectContaining({ message: expect.stringContaining(documentUrl), cause: error }),
            'Some data could not be synced',
        );
    });

    it('does not report failed documents after failed syncs', async () => {
        // Arrange
        fakeSync({
            failedDocuments: [{ url: 'https://alice.example/posts/1', error: new Error(), isExternal: false }],
            error: new Error('Sync failed'),
        });

        await connect(localFirst);

        // Act
        await expect(localFirst.sync()).rejects.toThrow('Sync failed');

        // Assert
        expect(report).not.toHaveBeenCalled();
        expect(localFirst.failedDocuments).toEqual({ 'https://alice.example/posts/1': [expect.any(Error)] });
    });

    it('uses error limits', async () => {
        // Arrange
        const connectSync = vi.spyOn(Sync.requireInstance(), 'connect');

        localFirst.maxErrors = 20;
        localFirst.maxExternalErrors = 30;

        // Act
        await connect(localFirst);

        // Assert
        expect(connectSync).toHaveBeenCalledWith(expect.objectContaining({ maxErrors: 20, maxExternalErrors: 30 }));
    });

    it('clears failed documents when syncing again', async () => {
        // Arrange
        fakeSync({
            failedDocuments: [{ url: 'https://alice.example/posts/1', error: new Error(), isExternal: false }],
        });

        await connect(localFirst);
        await localFirst.sync();

        fakeSync();

        // Act
        await localFirst.sync();

        // Assert
        expect(localFirst.failedDocuments).toEqual({});
        expect(localFirst.failedFiles).toEqual({});
    });

    it('completes syncs when reporting failures throws', async () => {
        // Arrange
        const error = new Error('Errors disabled');
        const onSyncCompleted = vi.fn();

        report.mockRejectedValue(error);
        fakeSync({
            failedDocuments: [
                { url: 'https://alice.example/posts/1', error: new Error('Forbidden'), isExternal: false },
            ],
        });
        Events.on('sync:completed', onSyncCompleted);

        await connect(localFirst);

        // Act
        await expect(localFirst.sync()).rejects.toThrow(error);

        // Assert
        expect(localFirst.status).toEqual(SyncStatuses.Online);
        expect(onSyncCompleted).toHaveBeenCalledWith({ succeeded: true });
    });
});
