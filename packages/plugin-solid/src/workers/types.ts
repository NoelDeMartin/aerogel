import type { Fetch } from '@noeldemartin/solid-utils';

import type { UvdslTokenDetails } from './runtime/sessions/UvdslWorkerSession.lazy';

export type WorkerSessionName = keyof WorkerSessions;
export type WorkerSessionLoader = () => Promise<{ default: WorkerSessionConstructor }>;
export type WorkerCredentials = {
    [Name in WorkerSessionName]: { session: Name; data: WorkerSessions[Name] };
}[WorkerSessionName];

export interface WorkerSessions {
    uvdsl: UvdslTokenDetails;
}

export interface WorkerSession<TData = unknown> {
    authFetch: Fetch;
    setCredentials(data: TData): Promise<void>;
}

export interface WorkerSessionConstructor {
    // oxlint-disable-next-line typescript/no-explicit-any
    new (requestCredentials: () => Promise<any>): WorkerSession;
}
