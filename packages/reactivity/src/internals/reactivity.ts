import { ReactiveEffect } from 'vue';

export function untracked<T>(operation: () => T): T {
    const effect = new ReactiveEffect(operation);

    try {
        return effect.run();
    } finally {
        effect.stop();
    }
}
