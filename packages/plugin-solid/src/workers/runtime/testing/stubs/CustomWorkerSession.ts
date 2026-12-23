import type { WorkerSession } from '@aerogel/plugin-solid/workers/types';

export default class CustomWorkerSession implements WorkerSession<string> {
    private token?: string;

    public async setCredentials(token: string): Promise<void> {
        this.token = token;
    }

    public async authFetch(): Promise<Response> {
        return new Response(this.token);
    }
}
