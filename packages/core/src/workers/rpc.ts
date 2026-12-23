import { fail, toError } from '@noeldemartin/utils';

const plainErrorSerializer: RpcErrorSerializer = {
    serialize(error): PlainError {
        const { name, message, stack } = toError(error);

        return { name, message, stack };
    },
    restore({ name, message, stack }: PlainError) {
        return Object.assign(new Error(message), { name, stack });
    },
};

type PlainError = Pick<Error, 'name' | 'message' | 'stack'>;

interface PendingRequest {
    onChunk(chunk: unknown): void;
    resolve(value: unknown): void;
    reject(error: Error): void;
}

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
    return typeof value === 'object' && value !== null && Symbol.asyncIterator in value;
}

// oxlint-disable-next-line typescript/no-explicit-any
export type RpcMethods = Record<string, (...args: any[]) => unknown>;

export type RpcChunk<T> = T extends (...args: never[]) => AsyncIterable<infer TChunk> ? TChunk : never;

export type RpcMessage =
    | { rpc: 'call'; id: number; method: string; args: unknown[] }
    | { rpc: 'chunk'; id: number; value: unknown }
    | { rpc: 'result'; id: number; value: unknown }
    | { rpc: 'error'; id: number; error: unknown };

export interface RpcPort {
    postMessage(message: unknown): void;
    addEventListener(type: 'message', listener: (event: MessageEvent) => unknown): void;
}

export interface RpcErrorSerializer {
    serialize(error: unknown): unknown;
    restore(serializedError: unknown): Error;
}

export interface RpcEndpointOptions {
    errorSerializer?: RpcErrorSerializer;
    prepareMessage?(message: RpcMessage): RpcMessage;
}

export interface RpcEndpoint<TRemote extends RpcMethods> {
    call<T extends keyof TRemote & string>(
        method: T,
        ...args: Parameters<TRemote[T]>
    ): Promise<Awaited<ReturnType<TRemote[T]>>>;
    stream<T extends keyof TRemote & string>(
        method: T,
        ...args: Parameters<TRemote[T]>
    ): AsyncGenerator<RpcChunk<TRemote[T]>>;
    rejectPending(error: Error): void;
}

export function createRpcEndpoint<TRemote extends RpcMethods>(
    port: RpcPort,
    methods: RpcMethods,
    options: RpcEndpointOptions = {},
): RpcEndpoint<TRemote> {
    const errorSerializer = options.errorSerializer ?? plainErrorSerializer;
    const pending = new Map<number, PendingRequest>();
    const post = (message: RpcMessage) => port.postMessage(options.prepareMessage?.(message) ?? message);
    let lastId = 0;

    function request(method: string, args: unknown[], onChunk: (chunk: unknown) => void = () => null) {
        const id = ++lastId;
        const response = new Promise((resolve, reject) => pending.set(id, { onChunk, resolve, reject }));

        try {
            post({ rpc: 'call', id, method, args });
        } catch (error) {
            pending.get(id)?.reject(toError(error));
            pending.delete(id);
        }

        return { id, response };
    }

    async function respond(id: number, method: string, args: unknown[]): Promise<void> {
        try {
            const result = (methods[method] ?? fail<never>(`Unknown method '${method}'`))(...args);

            if (!isAsyncIterable(result)) {
                post({ rpc: 'result', id, value: await result });

                return;
            }

            for await (const chunk of result) {
                post({ rpc: 'chunk', id, value: chunk });
            }

            post({ rpc: 'result', id, value: undefined });
        } catch (error) {
            post({ rpc: 'error', id, error: errorSerializer.serialize(error) });
        }
    }

    port.addEventListener('message', ({ data }: MessageEvent<RpcMessage>) => {
        switch (data?.rpc) {
            case 'call':
                void respond(data.id, data.method, data.args);
                break;
            case 'chunk':
                pending.get(data.id)?.onChunk(data.value);
                break;
            case 'result':
                pending.get(data.id)?.resolve(data.value);
                pending.delete(data.id);
                break;
            case 'error':
                pending.get(data.id)?.reject(errorSerializer.restore(data.error));
                pending.delete(data.id);
                break;
        }
    });

    return {
        call(method, ...args) {
            return request(method, args).response as Promise<Awaited<ReturnType<TRemote[typeof method]>>>;
        },
        async *stream(method, ...args) {
            const chunks: unknown[] = [];
            let settled = null as { error?: Error } | null;
            let notify = () => {};
            const { id, response } = request(method, args, (chunk) => {
                chunks.push(chunk);
                notify();
            });

            response
                .then(
                    () => (settled = {}),
                    (error) => (settled = { error: toError(error) }),
                )
                .finally(() => notify());

            try {
                while (true) {
                    if (chunks.length > 0) {
                        yield chunks.shift() as RpcChunk<TRemote[typeof method]>;

                        continue;
                    }

                    if (settled?.error) {
                        throw settled.error;
                    }

                    if (settled) {
                        return;
                    }

                    await new Promise<void>((resolve) => (notify = resolve));
                }
            } finally {
                pending.delete(id);
            }
        },
        rejectPending(error) {
            pending.forEach((request) => request.reject(error));
            pending.clear();
        },
    };
}
