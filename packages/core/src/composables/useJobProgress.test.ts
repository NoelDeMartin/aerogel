import FakeJob from '@aerogel/core/testing/stubs/FakeJob';
import { describe, expect, it } from 'vite-plus/test';
import { effectScope, nextTick, shallowRef } from 'vue';

import { useJobProgress } from './useJobProgress';

describe('useJobProgress', () => {
    it('starts from the current progress', async () => {
        // Arrange
        const job = new FakeJob(2);

        await job.completeItem(0);

        // Act
        const { progress, count } = useJobProgress(job);

        // Assert
        expect(progress.value).toEqual(0.5);
        expect(count.value).toEqual({ completed: 1, total: 2 });
    });

    it('updates progress', async () => {
        // Arrange
        const job = new FakeJob(2);
        const { progress, count } = useJobProgress(job);

        // Act
        await job.completeItem(0);

        // Assert
        expect(progress.value).toEqual(0.5);
        expect(count.value).toEqual({ completed: 1, total: 2 });
    });

    it('updates stalled jobs', async () => {
        // Arrange
        const job = new FakeJob(2);
        const retryAt = new Date(Date.now() + 10_000);
        const { stalled } = useJobProgress(job);

        // Act & Assert
        await job.setStalled({ reason: 'rate-limited', retryAt });
        expect(stalled.value).toEqual({ reason: 'rate-limited', retryAt });

        await job.setStalled(null);
        expect(stalled.value).toBeNull();
    });

    it('follows job changes', async () => {
        // Arrange
        const firstJob = new FakeJob(2);
        const secondJob = new FakeJob(4);
        const job = shallowRef(firstJob);
        const { progress, count } = useJobProgress(job);

        await secondJob.completeItem(0);

        // Act
        job.value = secondJob;

        await nextTick();
        await firstJob.completeItem(0);

        // Assert
        expect(progress.value).toEqual(0.25);
        expect(count.value).toEqual({ completed: 1, total: 4 });
    });

    it('resets progress without a job', async () => {
        // Arrange
        const activeJob = new FakeJob(2);
        const job = shallowRef<FakeJob | null>(activeJob);
        const { progress, count } = useJobProgress(job);

        await activeJob.completeItem(0);

        // Act
        job.value = null;

        await nextTick();
        await activeJob.completeItem(1);

        // Assert
        expect(progress.value).toEqual(0);
        expect(count.value).toBeNull();
    });

    it('stops updating when the scope is disposed', async () => {
        // Arrange
        const job = new FakeJob(2);
        const scope = effectScope();
        const { progress, count } = scope.run(() => useJobProgress(job))!;

        await job.completeItem(0);

        // Act
        scope.stop();

        await job.completeItem(1);

        // Assert
        expect(progress.value).toEqual(0.5);
        expect(count.value).toEqual({ completed: 1, total: 2 });
    });
});
