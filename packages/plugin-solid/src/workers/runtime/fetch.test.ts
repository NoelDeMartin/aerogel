import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { createWorkerFetch } from './fetch';
import type { WorkerCredentialsProvider } from './fetch';
import type { UvdslTokenDetails } from './sessions/UvdslWorkerSession.lazy';

describe('createWorkerFetch', () => {
    let keyPair: CryptoKeyPair;
    const globalFetch = vi.fn<(url: URL, init: { headers: Headers }) => Promise<Response>>();

    beforeEach(async () => {
        vi.unstubAllGlobals();
        vi.stubGlobal('fetch', globalFetch);

        globalFetch.mockReset();
        globalFetch.mockImplementation(async () => new Response());

        keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    });

    it('signs uvdsl requests without a window', async () => {
        // Arrange
        const credentials = createUvdslCredentials({ expiresIn: 3600 });

        vi.stubGlobal('window', undefined);

        const fetch = createWorkerFetch(async () => credentials, vi.fn());

        // Act
        await fetch('https://pod.example/one?query', { method: 'PUT', body: 'content' });

        // Assert
        const headers = globalFetch.mock.calls[0]?.[1].headers;
        const proof = headers?.get('dpop')?.split('.')[1] ?? '';

        expect(headers?.get('authorization')).toBe(`DPoP ${credentials.data.access_token}`);
        expect(JSON.parse(atob(proof))).toMatchObject({ htm: 'PUT', htu: 'https://pod.example/one' });
    });

    it('requests credentials once for concurrent requests', async () => {
        // Arrange
        const requestCredentials = vi.fn(async () => createUvdslCredentials({ expiresIn: 3600 }));
        const fetch = createWorkerFetch(requestCredentials, vi.fn());

        // Act
        await Promise.all([fetch('https://pod.example/one'), fetch('https://pod.example/two')]);
        await fetch('https://pod.example/three');

        // Assert
        expect(globalFetch).toHaveBeenCalledTimes(3);
        expect(requestCredentials).toHaveBeenCalledOnce();
    });

    it('requests new credentials before they expire', async () => {
        // Arrange
        const expiring = createUvdslCredentials({ expiresIn: 60 });
        const renewed = createUvdslCredentials({ expiresIn: 3600 });
        const requestCredentials = vi.fn(async () => renewed).mockResolvedValueOnce(expiring);
        const fetch = createWorkerFetch(requestCredentials, vi.fn());

        await fetch('https://pod.example/one');

        // Act
        vi.setSystemTime(Date.now() + 45_000);

        await fetch('https://pod.example/two');

        // Assert
        expect(globalFetch.mock.calls.map(([, { headers }]) => headers.get('authorization'))).toEqual([
            `DPoP ${expiring.data.access_token}`,
            `DPoP ${renewed.data.access_token}`,
        ]);
    });

    it('does not send unauthenticated requests after the session ends', async () => {
        // Arrange
        const requestCredentials = vi
            .fn<WorkerCredentialsProvider>()
            .mockResolvedValueOnce(createUvdslCredentials({ expiresIn: 60 }))
            .mockResolvedValue(null);
        const fetch = createWorkerFetch(requestCredentials, vi.fn());

        await fetch('https://pod.example/one');

        // Act
        vi.setSystemTime(Date.now() + 45_000);

        const request = fetch('https://pod.example/two');

        // Assert
        await expect(request).rejects.toThrow('no longer active');
        expect(globalFetch).toHaveBeenCalledOnce();
    });

    it('recovers after failing to request credentials', async () => {
        // Arrange
        const requestCredentials = vi
            .fn(async () => createUvdslCredentials({ expiresIn: 3600 }))
            .mockRejectedValueOnce(new Error('Offline'));
        const fetch = createWorkerFetch(requestCredentials, vi.fn());

        // Act
        await expect(fetch('https://pod.example/one')).rejects.toThrow('Offline');
        await fetch('https://pod.example/two');

        // Assert
        expect(globalFetch).toHaveBeenCalledOnce();
    });

    it('uses the fallback without credentials', async () => {
        // Arrange
        const fallbackFetch = vi.fn(async () => new Response('fallback'));
        const requestCredentials = vi.fn(async () => null);
        const init = { method: 'PUT', body: 'content' };
        const fetch = createWorkerFetch(requestCredentials, fallbackFetch);

        // Act
        const response = await fetch('https://pod.example/one', init);

        await fetch('https://pod.example/two');

        // Assert
        expect(await response.text()).toBe('fallback');
        expect(fallbackFetch).toHaveBeenCalledWith('https://pod.example/one', init);
        expect(requestCredentials).toHaveBeenCalledOnce();
        expect(globalFetch).not.toHaveBeenCalled();
    });

    function createUvdslCredentials({ expiresIn }: { expiresIn: number }): {
        session: 'uvdsl';
        data: UvdslTokenDetails;
    } {
        const header = btoa(JSON.stringify({ alg: 'ES256' }));
        const payload = btoa(
            JSON.stringify({ webid: 'https://alice.example/#me', exp: Math.floor(Date.now() / 1000) + expiresIn }),
        );

        return {
            session: 'uvdsl',
            data: {
                access_token: `${header}.${payload}.signature`.replaceAll('=', ''),
                expires_in: expiresIn,
                token_type: 'DPoP',
                dpop_key_pair: keyPair,
            },
        };
    }
});
