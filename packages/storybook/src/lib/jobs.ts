import type { ArgTypes } from '@storybook/vue3-vite';
import type { Job } from 'soukai-bis';

export interface FakeJobOptions {
    progress: number;
    completed?: number;
    total?: number;
    rateLimitDelay?: number;
}

export type FakeJobArgs = Required<FakeJobOptions>;

export const fakeJobArgs: FakeJobArgs = {
    progress: 0.6,
    completed: 1234,
    total: 2056,
    rateLimitDelay: 0,
};

export const fakeJobArgTypes = {
    progress: { control: { type: 'range', min: 0, max: 1, step: 0.05 } },
    completed: { control: { type: 'number', min: 0 } },
    total: { control: { type: 'number', min: 0 }, description: 'Use 0 for jobs without an items count.' },
    rateLimitDelay: {
        control: { type: 'number', min: 0 },
        description: 'Seconds until throttled requests are retried.',
    },
} satisfies ArgTypes<FakeJobArgs>;

export function createFakeJob<T extends Job = Job>({
    progress,
    total = 0,
    completed = Math.round(progress * total),
    rateLimitDelay = 0,
}: FakeJobOptions): T {
    return {
        progress,
        count: total > 0 ? { completed, total } : null,
        stalled:
            rateLimitDelay > 0
                ? { reason: 'rate-limited', retryAt: new Date(Date.now() + rateLimitDelay * 1000) }
                : null,
        listeners: { add: () => () => {} },
        cancel: async () => {},
    } as unknown as T;
}
