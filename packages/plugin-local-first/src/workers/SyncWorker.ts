import { WorkerClient } from '@aerogel/core';
import type { SyncWorkerMethods } from '@aerogel/plugin-local-first/sync-worker';
import { Solid, soukaiErrorSerializer } from '@aerogel/plugin-solid';
import type { WorkerCredentials } from '@aerogel/plugin-solid';
import { serializeHeaders } from '@noeldemartin/solid-utils';
import { fail, required } from '@noeldemartin/utils';
import { restoreSyncConflict, restoreSyncJobEvent, restoreSyncJobResult, serializeSyncJobConfig } from 'soukai-bis';
import type {
    JobProgressSnapshot,
    SerializedModel,
    SerializedSyncConflict,
    SerializedSyncJobEvent,
    SolidEngineConfig,
    SyncConflictResolution,
    SyncJobRunner,
    SyncJobRunnerContext,
    SyncJobRunnerResult,
} from 'soukai-bis';

export type SyncWorkerEngineConfig = Pick<SolidEngineConfig, 'rateLimitsRetries' | 'rateLimitsMaxDelays'>;

export interface SerializedRequest {
    url: string;
    method: string;
    headers: [string, string][];
    body: string | Blob | ArrayBuffer | null;
}

export interface SerializedResponse {
    url: string;
    status: number;
    statusText: string;
    headers: [string, string][];
    body: ArrayBuffer;
}

export default class SyncWorker extends WorkerClient<SyncWorkerMethods> implements SyncJobRunner {
    protected override readonly errorSerializer = soukaiErrorSerializer;
    private contexts = new Map<number, SyncJobRunnerContext>();
    private lastJobId = 0;

    public async run(context: SyncJobRunnerContext): Promise<SyncJobRunnerResult> {
        const endpoint = await this.getEndpoint();

        if (context.signal.aborted) {
            return { cancelled: true, syncedDocumentUrls: [], syncedFileUrls: [] };
        }

        const jobId = ++this.lastJobId;
        const cancel = () => void endpoint.call('cancelJob', jobId).catch(() => null);

        this.contexts.set(jobId, context);
        context.signal.addEventListener('abort', cancel);

        try {
            const result = await endpoint.call('runJob', jobId, serializeSyncJobConfig(context.config), {
                rateLimitsRetries: Solid.rateLimitsRetries && Array.from(Solid.rateLimitsRetries),
                rateLimitsMaxDelays: Solid.rateLimitsMaxDelays,
            });

            return restoreSyncJobResult(result);
        } finally {
            this.contexts.delete(jobId);
            context.signal.removeEventListener('abort', cancel);
        }
    }

    protected async createWebWorker(): Promise<Worker> {
        const { default: WebWorker } = await import('virtual:aerogel-sync-worker');

        return new WebWorker();
    }

    private requireContext(jobId: number): SyncJobRunnerContext {
        return required(this.contexts.get(jobId), `Sync job ${jobId} is not running`);
    }

    // oxlint-disable-next-line typescript/explicit-module-boundary-types
    protected override localMethods() {
        return {
            getWorkerCredentials: async (): Promise<WorkerCredentials | null> =>
                Solid.authenticator?.getWorkerCredentials() ?? null,
            fetch: async ({ url, method, headers, body }: SerializedRequest): Promise<SerializedResponse> => {
                const response = await Solid.fetch(url, { method, headers, body });

                return {
                    url: response.url,
                    status: response.status,
                    statusText: response.statusText,
                    headers: serializeHeaders(response.headers),
                    body: await response.arrayBuffer(),
                };
            },
            resolveConflict: async (
                jobId: number,
                conflict: SerializedSyncConflict,
            ): Promise<SyncConflictResolution> => {
                const { config } = this.requireContext(jobId);
                const resolveConflict = config.resolveConflict ?? fail<never>('Sync job has no conflict resolver');

                return resolveConflict(await restoreSyncConflict(conflict));
            },
            createTypeIndex: async (jobId: number, visibility: 'public' | 'private'): Promise<SerializedModel> => {
                const { config } = this.requireContext(jobId);
                const createTypeIndex =
                    (visibility === 'public' ? config.createPublicTypeIndex : config.createPrivateTypeIndex) ??
                    fail<never>(`Sync job can't create ${visibility} type indexes`);

                return (await createTypeIndex()).serialize();
            },
            emit: async (jobId: number, serializedEvent: SerializedSyncJobEvent): Promise<void> => {
                const [event, ...payload] = await restoreSyncJobEvent(serializedEvent);

                await this.requireContext(jobId).emit(event, ...(payload as [never]));
            },
            updateProgress: (jobId: number, snapshot: JobProgressSnapshot): Promise<void> =>
                this.requireContext(jobId).updateProgress(snapshot),
            refreshLocalChanges: (jobId: number): Promise<void> => this.requireContext(jobId).refreshLocalChanges(),
        };
    }
}

export type SyncWorkerMainMethods = ReturnType<SyncWorker['localMethods']>;
