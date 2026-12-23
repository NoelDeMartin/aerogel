import type { RpcMessage } from '@aerogel/core/workers/rpc';
import { vi } from 'vite-plus/test';
import type { Mock } from 'vite-plus/test';

export default class FakeWorker extends EventTarget {
    public terminate: Mock<() => void> = vi.fn();

    public postMessage({ id }: RpcMessage): void {
        queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data: { rpc: 'result', id } })));
    }
}
