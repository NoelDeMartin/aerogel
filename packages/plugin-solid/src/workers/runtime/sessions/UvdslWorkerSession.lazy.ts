import type { WorkerSession } from '@aerogel/plugin-solid/workers/types';
import { required } from '@noeldemartin/utils';
import { SessionCore } from '@uvdsl/solid-oidc-client-browser/core';

const EXPIRATION_BUFFER_SECONDS = 30;

export type UvdslTokenDetails = Parameters<SessionCore['setTokenDetails']>[0];

export default class UvdslWorkerSession extends SessionCore implements WorkerSession<UvdslTokenDetails> {
    constructor(private requestTokenDetails: () => Promise<UvdslTokenDetails | null>) {
        super();

        // FIXME SessionCore uses window.crypto to sign requests, but window is not available in workers.
        // Remove this once it's fixed in https://github.com/uvdsl/solid-oidc-client-browser/pull/40
        globalThis.window ??= globalThis as Window & typeof globalThis;
    }

    public override restore(): Promise<void> {
        return (this.refreshPromise ??= this.loadTokenDetails().finally(() => this.clearRefreshPromise()));
    }

    public setCredentials(tokenDetails: UvdslTokenDetails): Promise<void> {
        return this.setTokenDetails(tokenDetails);
    }

    public override isExpired(): boolean {
        return this.getExpiresIn() < EXPIRATION_BUFFER_SECONDS;
    }

    private async loadTokenDetails(): Promise<void> {
        const tokenDetails = required(await this.requestTokenDetails(), 'The uvdsl session is no longer active');

        await this.setTokenDetails(tokenDetails);
    }
}
