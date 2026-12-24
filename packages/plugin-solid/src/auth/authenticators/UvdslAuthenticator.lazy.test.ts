import 'fake-indexeddb/auto';
import { appNamespace } from '@aerogel/core';
import { SessionIDB } from '@uvdsl/solid-oidc-client-browser/web';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import UvdslSession from './UvdslAuthenticator.lazy';

describe('UvdslSession', () => {
    beforeEach(async () => {
        const database = new SessionIDB(`${appNamespace()}-solid-oidc`);
        const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
            'sign',
            'verify',
        ]);

        await database.init();
        await database.setItem('client_id', 'https://app.example/clientid.jsonld');
        await database.setItem('token_endpoint', 'https://idp.example/token');
        await database.setItem('dpop_keypair', keyPair);
        await database.setItem('refresh_token', 'refresh-token');
    });

    it('forgets stored sessions rejected by the provider', async () => {
        // Arrange
        const fetch = vi.fn(async () => new Response('{"error":"invalid_grant"}', { status: 400 }));
        const session = new UvdslSession();

        vi.stubGlobal('fetch', fetch);

        // Act
        await session.restore();

        // Assert
        expect(fetch).toHaveBeenCalledOnce();
        expect(session.isActive).toBe(false);
        expect(await session.hasStoredSession()).toBe(false);
    });

    it.each([
        ['is unreachable', () => Promise.reject(new TypeError('Failed to fetch'))],
        ['has an internal error', () => Promise.resolve(new Response('', { status: 500 }))],
    ])('keeps stored sessions when the provider %s', async (_, respond) => {
        // Arrange
        const session = new UvdslSession();

        vi.stubGlobal('fetch', vi.fn(respond));

        // Act
        const restoring = session.restore();

        // Assert
        await expect(restoring).rejects.toThrow();
        expect(session.isActive).toBe(false);
        expect(await session.hasStoredSession()).toBe(true);
    });
});
