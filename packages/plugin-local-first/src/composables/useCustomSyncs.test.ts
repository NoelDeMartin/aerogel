import { Errors } from '@aerogel/core';
import LocalFirst from '@aerogel/plugin-local-first/services/LocalFirst';
import type { CustomSync, CustomSyncStatus } from '@aerogel/plugin-local-first/services/LocalFirst';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { ref } from 'vue';
import type { MaybeRef } from 'vue';

import { useCustomSyncs } from './useCustomSyncs';

describe('useCustomSyncs', () => {
    beforeEach(() => {
        LocalFirst.customSyncs = [];
    });

    it('tracks active syncs', () => {
        // Arrange
        const status = ref<CustomSyncStatus | null>(null);

        LocalFirst.customSyncs = [
            fakeCustomSync(status),
            fakeCustomSync({ label: 'Covers', progress: 0.5, paused: true }),
        ];

        const { statuses, running } = useCustomSyncs();

        expect(statuses.value.map(({ label }) => label)).toEqual(['Covers']);
        expect(running.value).toBe(false);

        // Act
        status.value = { label: 'Recipes', progress: 0 };

        // Assert
        expect(statuses.value.map(({ label }) => label)).toEqual(['Recipes', 'Covers']);
        expect(running.value).toBe(true);
    });

    it('pauses and stops active syncs, even if they are already paused', async () => {
        // Arrange
        const idle = fakeCustomSync(null);
        const runningSync = fakeCustomSync({ label: 'Recipes', progress: 0 });
        const pausedSync = fakeCustomSync({ label: 'Covers', progress: 0, paused: true });

        LocalFirst.customSyncs = [idle, runningSync, pausedSync];

        const { pause, stop } = useCustomSyncs();

        // Act
        await pause();
        await stop();

        // Assert
        expect(idle.pause).not.toHaveBeenCalled();
        expect(idle.stop).not.toHaveBeenCalled();

        for (const sync of [runningSync, pausedSync]) {
            expect(sync.pause).toHaveBeenCalledOnce();
            expect(sync.stop).toHaveBeenCalledOnce();
        }
    });

    it('only resumes paused syncs', async () => {
        // Arrange
        const runningSync = fakeCustomSync({ label: 'Recipes', progress: 0 });
        const pausedSync = fakeCustomSync({ label: 'Covers', progress: 0, paused: true });

        LocalFirst.customSyncs = [runningSync, pausedSync];

        // Act
        await useCustomSyncs().resume();

        // Assert
        expect(runningSync.resume).not.toHaveBeenCalled();
        expect(pausedSync.resume).toHaveBeenCalledOnce();
    });

    it('waits for the remaining syncs when pausing fails', async () => {
        // Arrange
        const error = new Error('Pause failed');
        const failing = fakeCustomSync({ label: 'Recipes', progress: 0 });
        const slow = fakeCustomSync({ label: 'Covers', progress: 0 });
        const report = vi.spyOn(Errors.requireInstance(), 'report').mockResolvedValue();
        let slowPaused = false;

        vi.mocked(failing.pause).mockImplementation(() => {
            throw error;
        });
        vi.mocked(slow.pause).mockImplementation(async () => {
            await Promise.resolve();

            slowPaused = true;
        });

        LocalFirst.customSyncs = [failing, slow];

        // Act
        await useCustomSyncs().pause();

        // Assert
        expect(slowPaused).toBe(true);
        expect(report).toHaveBeenCalledExactlyOnceWith(error);
    });

    function fakeCustomSync(status: MaybeRef<CustomSyncStatus | null>): CustomSync {
        return {
            status: ref(status),
            pause: vi.fn(),
            resume: vi.fn(),
            stop: vi.fn(),
        };
    }
});
