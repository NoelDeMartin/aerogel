import { appNamespace } from '@aerogel/core';

function defaultTabStorage(): ResumeStorage | null {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
}

export type ResumeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function resumeAttemptKey(): string {
    return `${appNamespace()}:solid-login-resumed`;
}

export function shouldResumeLogin(isOnline: boolean, tab: ResumeStorage | null = defaultTabStorage()): boolean {
    return isOnline && (tab?.getItem(resumeAttemptKey()) ?? null) === null;
}

export function markResumeAttempt(tab: ResumeStorage | null = defaultTabStorage()): void {
    tab?.setItem(resumeAttemptKey(), 'true');
}

export function clearResumeAttempt(tab: ResumeStorage | null = defaultTabStorage()): void {
    tab?.removeItem(resumeAttemptKey());
}
