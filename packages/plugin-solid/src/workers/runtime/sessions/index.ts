import type { WorkerSessionLoader } from '@aerogel/plugin-solid/workers/types';
import appWorkerSessions from 'virtual:aerogel-worker-sessions';

export const workerSessions: Record<string, WorkerSessionLoader> = {
    uvdsl: () => import('./UvdslWorkerSession.lazy'),
    ...(appWorkerSessions as Record<string, WorkerSessionLoader>),
};
