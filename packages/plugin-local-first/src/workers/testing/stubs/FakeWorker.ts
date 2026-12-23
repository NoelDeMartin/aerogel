import { vi } from 'vite-plus/test';
import type { Mock } from 'vite-plus/test';

export default class FakeWorker extends EventTarget {
    public terminate: Mock<() => void> = vi.fn();
    public scope = Object.assign(new EventTarget(), {
        postMessage: (message: unknown) => this.deliver(this, message),
    });

    public postMessage(message: unknown): void {
        this.deliver(this.scope, message);
    }

    private deliver(target: EventTarget, message: unknown): void {
        const data = structuredClone(message);

        queueMicrotask(() => target.dispatchEvent(new MessageEvent('message', { data })));
    }
}
