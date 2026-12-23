import { bootSync } from '@aerogel/reactivity/lib/sync';
import { Sync } from 'soukai-bis';
import type {
    ModelConstructor,
    ModelContainerUrls,
    SyncApplicationModel,
    SyncPersistedState,
    SyncSession,
    SyncStorageProvider,
    UserProfileManager,
} from 'soukai-bis';

const user: ReturnType<UserProfileManager['getProfile']> = {
    webId: 'https://alice.example/profile/card#me',
    shallow: false,
    unauthorizedDocumentUrls: [],
    unreadableDocumentUrls: [],
    missingDocumentUrls: [],
    publicTypeIndexUrls: [],
    privateTypeIndexUrls: [],
    storageUrls: ['https://alice.example/'],
    writableProfileUrl: 'https://alice.example/profile/card',
};

function testingStorageProvider(
    containerUrls: Record<string, ModelContainerUrls> = {},
    ready?: Promise<void>,
): SyncStorageProvider {
    const state: SyncPersistedState = {
        setupPhase: null,
        setupPaused: false,
        setupContainerUrls: null,
        containerUrls,
        sources: [],
    };

    return {
        getState: async () => {
            await ready;

            return { ...state };
        },
        setState: (changes) => Object.assign(state, changes),
    };
}

export async function bootTestingSync(
    model: ModelConstructor,
    containerUrls: Partial<ModelContainerUrls> & { default: string },
    options: { storageReady?: Promise<void> } = {},
): Promise<void> {
    await bootSync({
        storageProvider: testingStorageProvider(
            { [model.modelName]: { registered: [], unlisted: [], instances: [], ...containerUrls } },
            options.storageReady,
        ),
        models: [{ model, registration: true }],
    });
}

export async function connectTestingSync(models: SyncApplicationModel[] = []): Promise<SyncSession> {
    await bootSync({ storageProvider: testingStorageProvider(), models });

    return Sync.connect({
        profileManager: { getProfile: () => user },
        networkConnectionManager: { isOnline: () => true },
        resumeSetupOnConnect: false,
        autoPush: false,
    });
}
