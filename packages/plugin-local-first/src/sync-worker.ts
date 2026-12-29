import { createRpcEndpoint } from '@aerogel/core/workers-rpc';
import type {
    SerializedRequest,
    SyncWorkerEngineConfig,
    SyncWorkerMainMethods,
} from '@aerogel/plugin-local-first/workers/SyncWorker';
import { bootWorkerSoukai, createWorkerFetch, soukaiErrorSerializer } from '@aerogel/plugin-solid/workers-runtime';
import { serializeHeaders } from '@noeldemartin/solid-utils';
import { required } from '@noeldemartin/utils';
import { SolidEngine, runSerializedSyncJob, setRemoteEngine } from 'soukai-bis';
import type { IndexedDBEngine, SerializedSyncJobConfig, SerializedSyncJobResult } from 'soukai-bis';

const NULL_BODY_STATUSES = [101, 204, 205, 304];

let engine: IndexedDBEngine | null = null;
const jobs = new Map<number, AbortController>();

async function serializeRequest(input: RequestInfo | URL, init: RequestInit = {}): Promise<SerializedRequest> {
    const request = input instanceof Request ? input : null;
    const body = init.body ?? (request && !['GET', 'HEAD'].includes(request.method) ? await request.blob() : null);

    if (body !== null && !(typeof body === 'string' || body instanceof Blob || body instanceof ArrayBuffer)) {
        throw new Error('Sync worker can only proxy string, Blob, or ArrayBuffer request bodies');
    }

    return {
        url: request?.url ?? String(input),
        method: init.method ?? request?.method ?? 'GET',
        headers: serializeHeaders(new Headers(init.headers ?? request?.headers)),
        body,
    };
}

async function proxiedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const { url, status, statusText, headers, body } = await main.call('fetch', await serializeRequest(input, init));
    const response = new Response(NULL_BODY_STATUSES.includes(status) ? null : body, { status, statusText, headers });

    return Object.defineProperty(response, 'url', { value: url });
}

const methods = {
    async boot(namespace: string): Promise<void> {
        engine = await bootWorkerSoukai(namespace);
    },

    async runJob(
        jobId: number,
        config: SerializedSyncJobConfig,
        engineConfig: SyncWorkerEngineConfig,
    ): Promise<SerializedSyncJobResult> {
        const localEngine = required(engine, 'Sync worker has not been booted');
        const abortController = new AbortController();

        localEngine.invalidateCaches();

        setRemoteEngine(
            new SolidEngine({
                ...engineConfig,
                fetch: createWorkerFetch(() => main.call('getWorkerCredentials'), proxiedFetch),
            }),
        );

        jobs.set(jobId, abortController);

        try {
            return await runSerializedSyncJob({
                config,
                signal: abortController.signal,
                callbacks: {
                    createPublicTypeIndex: () => main.call('createTypeIndex', jobId, 'public'),
                    createPrivateTypeIndex: () => main.call('createTypeIndex', jobId, 'private'),
                    resolveConflict: (conflict) => main.call('resolveConflict', jobId, conflict),
                },
                onEvent: (event) => main.call('emit', jobId, event),
                onUpdated: (snapshot) => main.call('updateProgress', jobId, snapshot),
                refreshLocalChanges: () => main.call('refreshLocalChanges', jobId),
            });
        } finally {
            jobs.delete(jobId);
        }
    },

    cancelJob(jobId: number): void {
        jobs.get(jobId)?.abort();
    },
};

export type SyncWorkerMethods = typeof methods;

const main = createRpcEndpoint<SyncWorkerMainMethods>(self, methods, { errorSerializer: soukaiErrorSerializer });
