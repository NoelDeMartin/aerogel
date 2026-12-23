import { workerSessions } from '@aerogel/plugin-solid/workers/runtime/sessions';
import type { WorkerCredentials, WorkerSession } from '@aerogel/plugin-solid/workers/types';
import type { Fetch } from '@noeldemartin/solid-utils';
import { fail } from '@noeldemartin/utils';

async function createSession(requestCredentials: WorkerCredentialsProvider): Promise<WorkerSession | null> {
    const credentials = await requestCredentials();

    if (!credentials) {
        return null;
    }

    const loadSession =
        workerSessions[credentials.session] ??
        fail<never>(
            `Worker session '${credentials.session}' not found, create it in src/auth/worker-sessions/${credentials.session}.ts`,
        );
    const { default: Session } = await loadSession();
    const session = new Session(async () => (await requestCredentials())?.data ?? null);

    await session.setCredentials(credentials.data);

    return session;
}

export type WorkerCredentialsProvider = () => Promise<WorkerCredentials | null>;

export function createWorkerFetch(requestCredentials: WorkerCredentialsProvider, fallbackFetch: Fetch): Fetch {
    let sessionPromise: Promise<WorkerSession | null> | null = null;

    const getSession = () =>
        (sessionPromise ??= createSession(requestCredentials).catch((error) => {
            sessionPromise = null;

            throw error;
        }));

    return async (input: RequestInfo, init?: RequestInit) => {
        const session = await getSession();

        return session ? session.authFetch(input, init) : fallbackFetch(input, init);
    };
}
