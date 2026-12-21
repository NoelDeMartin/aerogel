import { appNamespace } from '@aerogel/core';
import { Storage, objectWithout } from '@noeldemartin/utils';

interface LegacyPreviousSession {
    profile?: {
        webId?: unknown;
        shallow?: unknown;
    };
    authenticator?: unknown;
    loginUrl?: unknown;
    error?: unknown;
}

export function migrateSolidProfilesStorage(): void {
    const key = `${appNamespace()}:solid`;
    const persisted = Storage.get<Record<string, unknown>>(key);

    if (!persisted || typeof persisted !== 'object' || !('profiles' in persisted)) {
        return;
    }

    Storage.set(key, objectWithout(persisted, ['profiles']));
}

export function migrateSolidPersistedState(): void {
    const key = `${appNamespace()}:solid`;
    const persisted = Storage.get<Record<string, unknown>>(key);

    if (!persisted || typeof persisted !== 'object') {
        return;
    }

    const previousSession = persisted.previousSession as LegacyPreviousSession | null | undefined;

    if (!previousSession || typeof previousSession !== 'object') {
        return;
    }

    const profile = previousSession.profile;
    const isCompleteProfile =
        typeof profile === 'object' && profile?.shallow === false && typeof profile.webId === 'string';

    if (isCompleteProfile) {
        if (!('error' in previousSession)) {
            return;
        }

        Storage.set(key, {
            ...persisted,
            previousSession: {
                profile,
                authenticator: previousSession.authenticator,
                loginUrl: previousSession.loginUrl,
            },
        });

        return;
    }

    Storage.set(key, {
        ...persisted,
        previousSession: null,
    });
}
