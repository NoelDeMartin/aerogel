declare module 'virtual:aerogel' {
    export interface VirtualAerogel {
        name: string;
        namespace: string;
        version: string;
        basePath: string;
        sourceHash: string;
        sourceUrl?: string;
        locales: Record<string, string>;
        themeColor?: { light: string; dark: string };
    }

    const virtual: VirtualAerogel;

    export default virtual;
}

declare module 'virtual:aerogel-solid' {
    import type { ClientIDDocument } from '@aerogel/vite';

    export interface VirtualAerogelSolid {
        clientID?: ClientIDDocument;
    }

    const virtual: VirtualAerogelSolid;

    export default virtual;
}

declare module 'virtual:aerogel-models' {
    const models: Record<string, Record<string, unknown>>;

    export default models;
}

declare module 'virtual:aerogel-models-worker' {
    const ModelsWorker: new () => Worker;

    export default ModelsWorker;
}

declare module 'virtual:aerogel-sync-worker' {
    const SyncWorker: new () => Worker;

    export default SyncWorker;
}

declare module 'virtual:aerogel-worker-sessions' {
    const sessions: Record<string, () => Promise<unknown>>;

    export default sessions;
}

declare module 'virtual:aerogel-messages' {
    const messages: Record<string, () => Promise<unknown>>;

    export default messages;
}

declare module 'virtual:aerogel-migrations' {
    const migrations: Record<string, () => Promise<unknown>>;

    export default migrations;
}
