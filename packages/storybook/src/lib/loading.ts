import { after, arrayFilter } from '@noeldemartin/utils';

import { getStartupErrorsSummary } from './startup';

const SETTLED_DELAY = 200;
const SETTLED_TIMEOUT = 15000;
const PAGE_TEXT_MAX_LENGTH = 500;
const STORY_CONTENT = '[data-story-content]';
const DIALOGS = '[role="dialog"], [role="alertdialog"]';
const pendingOperations = new Set<Promise<unknown>>();

function isLoading(): boolean {
    return pendingOperations.size > 0 || !!document.querySelector('[data-loading-indicator]');
}

function isVisible(element: Element): boolean {
    const { width, height } = element.getBoundingClientRect();

    return width * height > 1 && element.checkVisibility({ visibilityProperty: true });
}

function isBlank(): boolean {
    const content = document.querySelector<HTMLElement>(STORY_CONTENT);

    if (!content || content.innerText.trim()) {
        return false;
    }

    const elements = document.querySelectorAll(`${STORY_CONTENT} *, ${DIALOGS}`);

    return !Array.from(elements).some(isVisible);
}

async function isSettled(loading: boolean): Promise<boolean> {
    const html = document.body.innerHTML;
    const wasLoading = isLoading();

    await after({ ms: SETTLED_DELAY });

    const isStable = document.body.innerHTML === html && isLoading() === wasLoading;

    return isStable && wasLoading === loading && !isBlank();
}

function getUnsettledReason(loading: boolean): string {
    if (isBlank()) {
        return 'Story did not render anything.';
    }

    return loading
        ? 'Story did not settle in a loading state, remove the `loading` parameter if it is not expected.'
        : 'Story did not settle, use the `loading` parameter if it should be loading.';
}

function getPageSummary(): string {
    const text = document.body.innerText.replace(/\s+/g, ' ').trim();

    return `Page text:\n${text.slice(0, PAGE_TEXT_MAX_LENGTH) || '(empty)'}`;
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
                arrayFilter([getUnsettledReason(loading), getStartupErrorsSummary(), getPageSummary()]).join('\n\n'),
            );
        }
    }
}
