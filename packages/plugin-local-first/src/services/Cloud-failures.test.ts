import { Errors, Events } from '@aerogel/core';
import { CloudStatus } from '@aerogel/plugin-local-first/services/Cloud.state';
import { connect, fakeSync, invadedCloud } from '@aerogel/plugin-local-first/services/testing/helpers';
import type { InvadedCloud } from '@aerogel/plugin-local-first/services/testing/helpers';
import Post from '@aerogel/plugin-local-first/testing/stubs/models/Post';
import type { ExternalSource } from 'soukai-bis';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type { MockInstance } from 'vite-plus/test';

describe('Cloud failures', () => {
    let cloud: InvadedCloud;
    let report: MockInstance<typeof Errors.report>;

    beforeEach(() => {
        cloud = invadedCloud();
        report = vi.spyOn(Errors.requireInstance(), 'report').mockResolvedValue();
    });

    it('forwards external source errors', async () => {
        // Arrange
        const source: ExternalSource = { containerUrl: 'https://bob.example/posts/', models: [Post] };
        const documentEvent = { source, url: 'https://bob.example/posts/broken', error: new Error() };
        const fileEvent = { source, url: 'https://bob.example/posts/broken.png', error: new Error() };
        const documentListener = vi.fn();
        const fileListener = vi.fn();

        fakeSync({ failedExternalDocuments: [documentEvent], failedExternalFiles: [fileEvent] });
        Events.on('cloud:sync-external-document-failed', documentListener);
        Events.on('cloud:sync-external-file-failed', fileListener);

        await connect(cloud);
        await cloud.addExternalSource(source);

        // Act
        await cloud.sync();

        // Assert
        expect(documentListener).toHaveBeenCalledWith(documentEvent);
        expect(fileListener).toHaveBeenCalledWith(fileEvent);
    });

    it('reports failed documents and files after successful syncs', async () => {
        // Arrange
        const documentUrl = 'https://alice.example/posts/1';
        const fileUrl = 'https://alice.example/posts/image.png';
        const documentError = new Error('Forbidden');
        const fileError = new Error('Too large');
        const documentListener = vi.fn();
        const fileListener = vi.fn();

        fakeSync({
            failedDocuments: [{ url: documentUrl, error: documentError }],
            failedFiles: [{ url: fileUrl, error: fileError }],
        });
        Events.on('cloud:sync-document-failed', documentListener);
        Events.on('cloud:sync-file-failed', fileListener);

        await connect(cloud);

        // Act
        await cloud.sync();

        // Assert
        expect(documentListener).toHaveBeenCalledWith({ url: documentUrl, error: documentError });
        expect(fileListener).toHaveBeenCalledWith({ url: fileUrl, error: fileError });
        expect(cloud.failedDocuments).toEqual({ [documentUrl]: [documentError] });
        expect(cloud.failedFiles).toEqual({ [fileUrl]: [fileError] });
        expect(cloud.hasSyncWarnings).toBe(true);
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
            'Some changes could not be synced',
        );
    });

    it('reports a single failed document with its error as the cause', async () => {
        // Arrange
        const documentUrl = 'https://alice.example/posts/1';
        const error = new Error('Forbidden');

        fakeSync({ failedDocuments: [{ url: documentUrl, error }] });

        await connect(cloud);

        // Act
        await cloud.sync();

        // Assert
        expect(report).toHaveBeenCalledWith(
            expect.objectContaining({ message: expect.stringContaining(documentUrl), cause: error }),
            'Some changes could not be synced',
        );
    });

    it('does not report failed documents after failed syncs', async () => {
        // Arrange
        fakeSync({
            failedDocuments: [{ url: 'https://alice.example/posts/1', error: new Error() }],
            error: new Error('Sync failed'),
        });

        await connect(cloud);

        // Act
        await expect(cloud.sync()).rejects.toThrow('Sync failed');

        // Assert
        expect(report).not.toHaveBeenCalled();
        expect(cloud.hasSyncWarnings).toBe(true);
    });

    it('clears failed documents when syncing again', async () => {
        // Arrange
        fakeSync({ failedDocuments: [{ url: 'https://alice.example/posts/1', error: new Error() }] });

        await connect(cloud);
        await cloud.sync();

        fakeSync();

        // Act
        await cloud.sync();

        // Assert
        expect(cloud.failedDocuments).toEqual({});
        expect(cloud.hasSyncWarnings).toBe(false);
    });

    it('reports failed external documents and files after successful syncs', async () => {
        // Arrange
        const source: ExternalSource = { containerUrl: 'https://bob.example/posts/', models: [Post] };
        const documentEvent = { source, url: 'https://bob.example/posts/1', error: new Error('Forbidden') };
        const fileEvent = { source, url: 'https://bob.example/posts/image.png', error: new Error('Too large') };

        fakeSync({ failedExternalDocuments: [documentEvent], failedExternalFiles: [fileEvent] });

        await connect(cloud);
        await cloud.addExternalSource(source);

        // Act
        await cloud.sync();

        // Assert
        expect(cloud.failedDocuments).toEqual({});
        expect(cloud.failedFiles).toEqual({});
        expect(cloud.failedExternalDocuments).toEqual({ [documentEvent.url]: [documentEvent.error] });
        expect(cloud.failedExternalFiles).toEqual({ [fileEvent.url]: [fileEvent.error] });
        expect(cloud.hasSyncWarnings).toBe(false);
        expect(cloud.hasExternalSyncWarnings).toBe(true);
        expect(report).toHaveBeenCalledOnce();
        expect(report).toHaveBeenCalledWith(
            expect.objectContaining({
                message: expect.stringMatching(new RegExp(`${documentEvent.url}[\\s\\S]*${fileEvent.url}`)),
                cause: expect.objectContaining({ errors: [documentEvent.error, fileEvent.error] }),
            }),
            'Some data from other sources could not be synced',
        );
    });

    it('clears failed external documents when syncing again', async () => {
        // Arrange
        const source: ExternalSource = { containerUrl: 'https://bob.example/posts/', models: [Post] };

        fakeSync({ failedExternalDocuments: [{ source, url: 'https://bob.example/posts/1', error: new Error() }] });

        await connect(cloud);
        await cloud.addExternalSource(source);
        await cloud.sync();

        fakeSync();

        // Act
        await cloud.sync();

        // Assert
        expect(cloud.failedExternalDocuments).toEqual({});
        expect(cloud.hasExternalSyncWarnings).toBe(false);
    });

    it('completes syncs when reporting failures throws', async () => {
        // Arrange
        const error = new Error('Errors disabled');
        const onSyncCompleted = vi.fn();

        report.mockRejectedValue(error);
        fakeSync({ failedDocuments: [{ url: 'https://alice.example/posts/1', error: new Error('Forbidden') }] });
        Events.on('cloud:sync-completed', onSyncCompleted);

        await connect(cloud);

        // Act
        await expect(cloud.sync()).rejects.toThrow(error);

        // Assert
        expect(cloud.status).toEqual(CloudStatus.Online);
        expect(onSyncCompleted).toHaveBeenCalledWith({ succeeded: true });
    });
});
