import { createApp } from 'vue';
import type { Component } from 'vue';

export interface MountedComponent {
    container: HTMLDivElement;
    unmount(): void;
}

export function mountComponent(component: Component): MountedComponent {
    const container = document.createElement('div');
    const app = createApp(component);

    document.body.appendChild(container);
    app.mount(container);

    return {
        container,
        unmount() {
            app.unmount();
            container.remove();
        },
    };
}
