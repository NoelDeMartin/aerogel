import { translateWithDefault } from '@aerogel/core/lang';
import FakeJob from '@aerogel/core/testing/stubs/FakeJob';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { nextTick } from 'vue';
import type { ComponentProps } from 'vue-component-type-helpers';

import Markdown from './Markdown.vue';
import ProgressBar from './ProgressBar.vue';
import ProgressStatus from './ProgressStatus.vue';

describe('ProgressStatus', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    it('replaces the label while the job is rate limited', async () => {
        // Arrange
        const job = new FakeJob(4);
        const wrapper = mountStatus({ job, label: 'Synchronizing...' });

        // Act & Assert - In progress
        await job.completeItem(0);
        await nextTick();

        expect(wrapper.text()).toContain('Synchronizing...');
        expect(wrapper.text()).toContain('1 of 4');

        // Act & Assert - Rate limited
        await job.setStalled({ reason: 'rate-limited', retryAt: new Date(Date.now() + 2_000) });
        await nextTick();

        expect(wrapper.text()).toContain('waiting 2s');
        expect(wrapper.find('[role="status"]').text()).toBe('Too many requests, waiting to retry');
        expect(wrapper.text()).toContain('1 of 4');
        expect(wrapper.text()).not.toContain('Synchronizing...');

        // Act & Assert - Resumed
        vi.advanceTimersByTime(2_000);
        await nextTick();

        expect(wrapper.text()).toContain('Synchronizing...');
        expect(wrapper.text()).not.toContain('waiting');
        expect(wrapper.find('[role="status"]').text()).toBe('');
    });

    it('shows the job percentage by default', async () => {
        // Arrange
        const job = new FakeJob(4);

        await job.completeItem(0);

        // Act
        const wrapper = mountStatus({ job });

        // Assert
        expect(wrapper.findComponent(Markdown).text()).toBe('25% complete');
        expect(wrapper.findComponent(ProgressBar).attributes('aria-valuetext')).toBe('25% complete');
    });

    it('overrides the job count with details', () => {
        const wrapper = mountStatus({ job: new FakeJob(4), details: '3 recipes left' });

        expect(wrapper.text()).toContain('3 recipes left');
        expect(wrapper.text()).not.toContain('0 of 4');
    });

    it('overrides the job progress', async () => {
        // Arrange
        const job = new FakeJob(4);

        await job.completeItem(0);

        // Act
        const wrapper = mountStatus({ job, progress: 0.5 });

        // Assert
        expect(wrapper.findComponent(ProgressBar).attributes('aria-valuetext')).toBe('50% complete');
        expect(wrapper.text()).not.toContain('25% complete');
    });

    it('shows progress without a job', () => {
        const wrapper = mountStatus({ progress: 0 });

        expect(wrapper.findComponent(ProgressBar).attributes('aria-valuetext')).toBe('0% complete');
    });

    it('hides the progress bar without a job or progress', () => {
        const wrapper = mountStatus({ label: 'Synchronizing...' });

        expect(wrapper.text()).toBe('Synchronizing...');
        expect(wrapper.findComponent(ProgressBar).exists()).toBe(false);
    });

    it('stops the spinner and mutes the progress bar while paused', async () => {
        // Arrange
        const wrapper = mountStatus({ job: new FakeJob(4), colorClass: 'text-success-500' });

        expect(wrapper.find('.animate-spin').exists()).toBe(true);
        expect(wrapper.findComponent(ProgressBar).classes()).toContain('text-success-500');

        // Act
        await wrapper.setProps({ paused: true });

        // Assert
        expect(wrapper.find('.animate-spin').exists()).toBe(false);
        expect(wrapper.findComponent(ProgressBar).classes()).toContain('text-muted-text');
        expect(wrapper.findComponent(ProgressBar).classes()).not.toContain('text-success-500');
    });

    it('keeps the label when paused while rate limited', async () => {
        // Arrange
        const job = new FakeJob(4);

        await job.setStalled({ reason: 'rate-limited', retryAt: new Date(Date.now() + 2_000) });

        // Act
        const wrapper = mountStatus({ job, label: 'Synchronization paused', paused: true });

        // Assert
        expect(wrapper.text()).toContain('Synchronization paused');
        expect(wrapper.text()).not.toContain('Too many requests');
    });

    function mountStatus(props: ComponentProps<typeof ProgressStatus>) {
        return mount(ProgressStatus, { props, global: { mocks: { $td: translateWithDefault } } });
    }
});
