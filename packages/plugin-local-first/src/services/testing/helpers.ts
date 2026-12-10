import { CloudService } from '@aerogel/plugin-local-first/services/Cloud';
import { Solid } from '@aerogel/plugin-solid';
import type { Authenticator } from '@aerogel/plugin-solid';
import type { CompleteSolidUserProfile } from '@noeldemartin/solid-utils';
import { invade } from '@noeldemartin/utils';
import type { ListenersManager } from '@noeldemartin/utils';
import { SyncJob, TypeIndex, TypeRegistration } from 'soukai-bis';
import type {
    DocumentFailedEvent,
    ExternalDocumentFailedEvent,
    ExternalFileFailedEvent,
    FileFailedEvent,
    FilePushedEvent,
    ModelConstructor,
    ModelContainerUrls,
    ModelWithUrl,
    SyncJobListener,
    SyncJobResult,
    SyncSetupState,
} from 'soukai-bis';
import { vi } from 'vite-plus/test';

const invadedMethods = [
    'beforeLogout',
    'deserializePersistedState',
    'getSyncModel',
    'login',
    'logout',
    'resolveConflict',
    'bootSync',
    'serializePersistedState',
    'track',
    'watchLocalChanges',
] as const;

function addFakeFailure(failures: Map<string, unknown[]>, { url, error }: { url: string; error: unknown }): void {
    failures.set(url, [...(failures.get(url) ?? []), error]);
}

export type InvadedCloud = ReturnType<typeof invade<CloudService, (typeof invadedMethods)[number]>>;

export const user: CompleteSolidUserProfile = {
    webId: 'https://alice.example/profile/card#me',
    shallow: false,
    cloakedDocumentUrls: [],
    publicTypeIndexUrls: [],
    privateTypeIndexUrls: [],
    storageUrls: ['https://alice.example/'],
    writableProfileUrl: 'https://alice.example/profile/card',
};

export function invadedCloud(cloud: CloudService = new CloudService()): InvadedCloud {
    return invade(cloud, [...invadedMethods]);
}

export function logIn(): void {
    Solid.setState({ session: { user, loginUrl: user.webId, authenticator: {} as Authenticator } });
}

export async function connect(
    cloud: InvadedCloud,
    state: { setupState?: SyncSetupState | null; containerUrls?: Record<string, ModelContainerUrls> } = {},
): Promise<void> {
    logIn();
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, onLine: true });

    cloud.setState({
        autoPush: false,
        setupState: 'completed',
        ...state,
    });

    await cloud.bootSync();
    await cloud.login();
}

export function fakeTypeIndex(registrations: [ModelConstructor, string][] = []): ModelWithUrl<TypeIndex> {
    const typeIndex = new TypeIndex({ url: 'https://alice.example/settings/privateTypeIndex' }, { exists: true });

    typeIndex.relatedRegistrations.related = registrations.map(
        ([modelClass, instanceContainer]) =>
            new TypeRegistration({
                forClass: modelClass.getRDFClasses(),
                instanceContainer,
            }),
    );

    return typeIndex as ModelWithUrl<TypeIndex>;
}

export function fakeSync(
    options: {
        typeIndexes?: TypeIndex[];
        failedExternalDocuments?: ExternalDocumentFailedEvent[];
        failedExternalFiles?: ExternalFileFailedEvent[];
        failedDocuments?: DocumentFailedEvent[];
        failedFiles?: FileFailedEvent[];
        failedRegistrations?: ModelConstructor[];
        error?: Error;
        pushedFiles?: FilePushedEvent[];
        syncedFileUrls?: string[];
        onRun?: () => unknown;
    } = {},
): void {
    vi.spyOn(Solid.requireInstance(), 'findTypeIndexes').mockResolvedValue({
        publicTypeIndexes: [],
        privateTypeIndexes: (options.typeIndexes ?? []) as ModelWithUrl<TypeIndex>[],
    });
    vi.spyOn(SyncJob.prototype as unknown as { run(): Promise<SyncJobResult> }, 'run').mockImplementation(
        async function (this: SyncJob) {
            const { _listeners: listeners } = this as unknown as { _listeners: ListenersManager<SyncJobListener> };

            await options.onRun?.();

            if (options.failedRegistrations) {
                await listeners.emit('onModelsRegistrationFailed', {
                    models: options.failedRegistrations,
                    error: new Error('Registration failed'),
                    mode: 'container',
                });
            }

            for (const event of options.failedDocuments ?? []) {
                addFakeFailure(this.failedDocuments, event);

                await listeners.emit('onDocumentFailed', event);
            }

            for (const event of options.failedFiles ?? []) {
                addFakeFailure(this.failedFiles, event);

                await listeners.emit('onFileFailed', event);
            }

            for (const event of options.failedExternalDocuments ?? []) {
                addFakeFailure(this.failedExternalDocuments, event);

                await listeners.emit('onExternalDocumentFailed', event);
            }

            for (const event of options.failedExternalFiles ?? []) {
                addFakeFailure(this.failedExternalFiles, event);

                await listeners.emit('onExternalFileFailed', event);
            }

            for (const pushedFile of options.pushedFiles ?? []) {
                this.syncedFileUrls.add(pushedFile.url);

                await listeners.emit('onFilePushed', pushedFile);
            }

            for (const url of options.syncedFileUrls ?? []) {
                this.syncedFileUrls.add(url);
            }

            if (options.error) {
                this.completed.catch(() => null);

                throw options.error;
            }

            return {
                syncedDocumentUrls: new Set(),
                syncedFileUrls: new Set(),
                failedDocuments: this.failedDocuments,
                failedFiles: this.failedFiles,
                failedExternalDocuments: this.failedExternalDocuments,
                failedExternalFiles: this.failedExternalFiles,
            };
        },
    );
}
