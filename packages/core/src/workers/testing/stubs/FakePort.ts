export default class FakePort extends EventTarget {
    public remote?: FakePort;

    public postMessage(message: unknown): void {
        const data = structuredClone(message);

        queueMicrotask(() => this.remote?.dispatchEvent(new MessageEvent('message', { data })));
    }
}
