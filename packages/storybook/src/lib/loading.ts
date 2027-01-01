import { after } from '@noeldemartin/utils';

const SETTLED_DELAY = 200;
const SETTLED_TIMEOUT = 15000;
const pendingOperations = new Set<Promise<unknown>>();

function isLoading(): boolean {
    return pendingOperations.size > 0 || !!document.querySelector('[data-loading-indicator]');
}

async function isSettled(loading: boolean): Promise<boolean> {
    const html = document.body.innerHTML;
    const wasLoading = isLoading();

    await after({ ms: SETTLED_DELAY });

    const isStable = document.body.innerHTML === html && isLoading() === wasLoading;

    return isStable && wasLoading === loading;
}

export function resetStoryLoading(): void {
    pendingOperations.clear();
}

export async function trackStoryLoading<T>(operation: Promise<T>): Promise<T> {
    pendingOperations.add(operation);

    try {
        return await operation;
    } finally {
        pendingOperations.delete(operation);
    }
}

export async function waitUntilStorySettled({ loading = false }: { loading?: boolean } = {}): Promise<void> {
    const deadline = Date.now() + SETTLED_TIMEOUT;

    while (!(await isSettled(loading))) {
        if (Date.now() > deadline) {
            throw new Error(
                loading
                    ? 'Story did not settle in a loading state, remove the `loading` parameter if it is not expected.'
                    : 'Story did not settle, use the `loading` parameter if it should be loading.',
            );
        }
    }
}
