import type { AuthenticatorName } from '@aerogel/plugin-solid/auth';
import type { WorkerCredentials } from '@aerogel/plugin-solid/workers/types';
import type { CompleteSolidUserProfile, Fetch, SolidUserProfile } from '@noeldemartin/solid-utils';
import { arr, fail } from '@noeldemartin/utils';
import type { Closure, FluentArray, Nullable } from '@noeldemartin/utils';
import { SolidEngine } from 'soukai-bis';
import type { Engine } from 'soukai-bis';

type ListenerEvent = keyof AuthenticatorListener;
type ListenerEventPayload<
    Event extends ListenerEvent,
    Callback = AuthenticatorListener[Event],
> = Callback extends Closure ? Parameters<Callback> : never;

export interface AuthSession {
    user: CompleteSolidUserProfile;
    loginUrl: string;
    authenticator: Authenticator;
}

export interface AuthenticatedIdentity {
    webId: string;
    fetch: Fetch;
}

export interface AuthenticatorCapabilities {
    silentRestoreLeavesPage: boolean;
    promptLogin: boolean;
    staticClient: boolean;
}

export interface AuthenticatorLoginOptions {
    user?: Nullable<SolidUserProfile>;
    clientId?: string;
    tokenType?: 'DPoP' | 'Bearer';
    askForCredentials?: boolean;
    redirectUrl?: string;
}

export interface AuthenticatorListener {
    onSessionEnded?: () => Promise<void> | void;
    onAuthenticatedFetchReady?: (fetch: Fetch) => Promise<void> | void;
}

export default abstract class Authenticator {
    public name!: AuthenticatorName;
    public abstract readonly capabilities: AuthenticatorCapabilities;

    protected authenticatedFetch?: Fetch;
    protected listeners: FluentArray<AuthenticatorListener> = arr<AuthenticatorListener>([]);
    protected _engine?: SolidEngine;

    public abstract login(loginUrl: string, options?: AuthenticatorLoginOptions): Promise<void>;

    public abstract logout(): Promise<void>;

    public abstract handleRedirect(url: string): Promise<AuthenticatedIdentity | null>;

    public abstract restore(): Promise<AuthenticatedIdentity | null>;

    public abstract hasStoredSession(): Promise<boolean>;

    public async dismissRedirect(_: string): Promise<void> {
        // Nothing to do here
    }

    public async forgetStoredSession(): Promise<void> {
        // Nothing to do here
    }

    public get engine(): Engine {
        this._engine = this._engine ?? new SolidEngine({ fetch: this.requireAuthenticatedFetch() });

        return this._engine;
    }

    public async getWorkerCredentials(): Promise<WorkerCredentials | null> {
        return null;
    }

    public getAuthenticatedFetch(): Fetch | null {
        return this.authenticatedFetch ?? null;
    }

    public requireAuthenticatedFetch(): Fetch {
        return this.authenticatedFetch ?? fail('Authenticated fetch is not ready');
    }

    public addListener(listener: AuthenticatorListener): () => void {
        if (!this.listeners.includes(listener)) this.listeners.push(listener);

        return () => {
            this.removeListener(listener);
        };
    }

    public removeListener(listener: AuthenticatorListener): void {
        if (!this.listeners.includes(listener)) return;

        this.listeners.remove(listener);
    }

    protected async initAuthenticatedFetch(fetch: Fetch): Promise<void> {
        this.authenticatedFetch = fetch;

        await this.notifyListeners('onAuthenticatedFetchReady', fetch);
    }

    protected clearAuthenticatedFetch(): void {
        this.authenticatedFetch = undefined;
        this._engine = undefined;
    }

    protected async endSession(): Promise<void> {
        this.clearAuthenticatedFetch();

        await this.notifyListeners('onSessionEnded');
    }

    protected async notifyListeners<Event extends ListenerEvent>(
        event: Event,
        ...payload: ListenerEventPayload<Event>
    ): Promise<void> {
        await Promise.all(
            this.listeners.toArray().map(async (listener) => {
                const callback = listener[event] as Closure | undefined;

                await callback?.(...payload);
            }),
        );
    }
}
