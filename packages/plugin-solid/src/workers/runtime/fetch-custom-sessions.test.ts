import type { WorkerCredentials } from '@aerogel/plugin-solid/workers/types';
import { describe, expect, it, vi } from 'vite-plus/test';

import { createWorkerFetch } from './fetch';

vi.mock('virtual:aerogel-worker-sessions', () => ({
    default: { custom: () => import('./testing/stubs/CustomWorkerSession') },
}));

describe('createWorkerFetch with custom sessions', () => {
    it('uses sessions declared in the app', async () => {
        // Arrange
        const fallbackFetch = vi.fn();
        const fetch = createWorkerFetch(async () => createCredentials('custom'), fallbackFetch);

        // Act
        const response = await fetch('https://pod.example/one');

        // Assert
        expect(await response.text()).toBe('secret');
        expect(fallbackFetch).not.toHaveBeenCalled();
    });

    it('explains how to declare missing sessions', async () => {
        // Arrange
        const fetch = createWorkerFetch(async () => createCredentials('missing'), vi.fn());

        // Act & Assert
        await expect(fetch('https://pod.example/one')).rejects.toThrow('src/auth/worker-sessions/missing.ts');
    });

    function createCredentials(session: string): WorkerCredentials {
        return { session, data: 'secret' } as unknown as WorkerCredentials;
    }
});
