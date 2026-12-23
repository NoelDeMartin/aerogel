import { withoutProxies } from '@aerogel/core/workers/proxies';
import { createRpcEndpoint } from '@aerogel/core/workers/rpc';
import type { RpcEndpoint, RpcErrorSerializer, RpcMethods } from '@aerogel/core/workers/rpc';
import { toError } from '@noeldemartin/utils';

export type WorkerMethods = RpcMethods & { boot(namespace: string): unknown };

export default abstract class WorkerClient<TRemote extends WorkerMethods> {
    protected readonly errorSerializer?: RpcErrorSerializer;
    private endpoint: Promise<RpcEndpoint<TRemote>> | null = null;
    private worker: Worker | null = null;
    private rpc: RpcEndpoint<TRemote> | null = null;
    private _terminated = false;

    constructor(protected namespace: string) {}

    public get terminated(): boolean {
        return this._terminated;
    }

    public terminate(): void {
        this._terminated = true;
        this.dispose(new Error(`${this.constructor.name} was terminated`));
    }

    protected abstract createWebWorker(): Promise<Worker>;

    protected localMethods(): RpcMethods {
        return {};
    }

    protected getEndpoint(): Promise<RpcEndpoint<TRemote>> {
        if (this.endpoint) {
            return this.endpoint;
        }

        const endpoint = (this.endpoint = this.createEndpoint());

        endpoint.catch(() => this.endpoint === endpoint && (this.endpoint = null));

        return endpoint;
    }

    private async createEndpoint(): Promise<RpcEndpoint<TRemote>> {
        const worker = await this.createWebWorker();

        if (this._terminated) {
            worker.terminate();

            throw new Error(`${this.constructor.name} was terminated`);
        }

        this.worker = worker;

        const rpc = (this.rpc = createRpcEndpoint<TRemote>(worker, this.localMethods(), {
            errorSerializer: this.errorSerializer,
            prepareMessage: (message) => withoutProxies(message),
        }));

        worker.addEventListener('error', (event) => {
            this.worker === worker && this.dispose(new Error(`${this.constructor.name} failed: ${event.message}`));
        });

        try {
            await rpc.call('boot', ...([this.namespace] as Parameters<TRemote['boot']>));
        } catch (error) {
            this.worker === worker && this.dispose(toError(error));

            throw error;
        }

        return rpc;
    }

    private dispose(error: Error): void {
        this.worker?.terminate();
        this.rpc?.rejectPending(error);

        this.worker = null;
        this.rpc = null;
        this.endpoint = null;
    }
}
