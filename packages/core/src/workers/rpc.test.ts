import { describe, expect, it } from 'vite-plus/test';

import { createRpcEndpoint } from './rpc';
import type { RpcEndpointOptions, RpcMethods, RpcPort } from './rpc';
import FakePort from './testing/stubs/FakePort';

describe('createRpcEndpoint', () => {
    it('streams chunks', async () => {
        // Arrange
        const endpoint = connect({
            async *count(limit: number) {
                for (let i = 1; i <= limit; i++) {
                    yield i;
                }
            },
        });
        const chunks: number[] = [];

        // Act
        for await (const chunk of endpoint.stream('count', 3)) {
            chunks.push(chunk);
        }

        // Assert
        expect(chunks).toEqual([1, 2, 3]);
    });

    it('delivers chunks sent before a stream fails', async () => {
        // Arrange
        const endpoint = connect({
            async *fail() {
                yield 'first';

                throw new Error('Broken stream');
            },
        });
        const stream = endpoint.stream('fail');

        // Act & Assert
        await expect(stream.next()).resolves.toEqual({ done: false, value: 'first' });
        await expect(stream.next()).rejects.toThrow('Broken stream');
    });

    it('rejects pending calls and streams', async () => {
        // Arrange
        const endpoint = connect({
            wait: () => new Promise<void>(() => {}),
            async *stall() {
                yield 'first';

                await new Promise<void>(() => {});
            },
        });
        const stream = endpoint.stream('stall');

        await stream.next();

        const call = endpoint.call('wait');
        const chunk = stream.next();

        // Act
        endpoint.rejectPending(new Error('Worker crashed'));

        // Assert
        await expect(call).rejects.toThrow('Worker crashed');
        await expect(chunk).rejects.toThrow('Worker crashed');
    });

    it('restores plain errors by default', async () => {
        // Arrange
        const endpoint = connect({
            find: () => {
                throw new TypeError('Invalid url');
            },
        });

        // Act
        const error = await endpoint.call('find').catch((callError: unknown) => callError);

        // Assert
        expect(error).toBeInstanceOf(Error);
        expect(error).toMatchObject({ name: 'TypeError', message: 'Invalid url' });
    });

    it('restores errors with custom serializers', async () => {
        // Arrange
        const endpoint = connect(
            {
                find: () => {
                    throw new RangeError('Out of range');
                },
            },
            {
                errorSerializer: {
                    serialize: (error) => (error as Error).message,
                    restore: (message) => new RangeError(message as string),
                },
            },
        );

        // Act
        const call = endpoint.call('find');

        // Assert
        await expect(call).rejects.toStrictEqual(new RangeError('Out of range'));
    });

    it('rejects calls that cannot be cloned', async () => {
        // Arrange
        const endpoint = connect({ run: (_: unknown) => 'done' });

        // Act
        const call = endpoint.call('run', () => null);

        // Assert
        await expect(call).rejects.toThrow();
        await expect(endpoint.call('run', null)).resolves.toBe('done');
    });

    function connect<T extends RpcMethods>(methods: T, options?: RpcEndpointOptions) {
        const local = new FakePort();
        const remote = new FakePort();

        local.remote = remote;
        remote.remote = local;

        createRpcEndpoint(remote as unknown as RpcPort, methods, options);

        return createRpcEndpoint<T>(local as unknown as RpcPort, {}, options);
    }
});
