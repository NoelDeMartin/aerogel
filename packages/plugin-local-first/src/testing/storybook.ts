import { AppFake } from '@aerogel/core';
import LocalFirstFake from '@aerogel/plugin-local-first/services/LocalFirst.fake';
import { SolidFake } from '@aerogel/plugin-solid';
import type { ArgTypes } from '@storybook/vue3-vite';
import { SyncSetupStatuses, SyncStatuses } from 'soukai-bis';
import type { SyncSetupPhase, SyncSetupStatus, SyncStatus } from 'soukai-bis';
import { watch } from 'vue';

const disconnectedReasons = {
    disconnected: 'login-required',
    expired: 'session-expired',
    error: 'provider-unreachable',
} as const;

function getSetupPhase(ready: boolean, ongoing: boolean): SyncSetupPhase | null {
    if (ready) {
        return ongoing ? 'migrated' : 'completed';
    }

    return ongoing ? 'started' : null;
}

export const AccountSessions = ['logged-out', 'logged-in', 'disconnected', 'expired', 'error'] as const;

export type AccountSession = (typeof AccountSessions)[number];

export interface AccountStoryArgs {
    environment: 'development' | 'production';
    session: AccountSession;
    userName: string;
    loginOngoing: boolean;
    syncStatus: SyncStatus;
    syncReady: boolean;
    localChangesCount: number;
    syncError: string;
    setupStatus: SyncSetupStatus;
    setupOngoing: boolean;
    setupPaused: boolean;
    setupDismissed: boolean;
    setupError: string;
}

export const accountStoryArgs: AccountStoryArgs = {
    environment: 'production',
    session: 'logged-out',
    userName: 'Alice Cooper',
    loginOngoing: false,
    syncStatus: SyncStatuses.Disconnected,
    syncReady: false,
    localChangesCount: 0,
    syncError: '',
    setupStatus: SyncSetupStatuses.Pending,
    setupOngoing: false,
    setupPaused: false,
    setupDismissed: false,
    setupError: '',
};

export const accountStoryArgTypes = {
    environment: {
        control: 'inline-radio',
        options: ['development', 'production'],
        description: 'App environment (the login form shows a dev server shortcut in development).',
    },
    session: {
        control: 'select',
        options: AccountSessions,
        description:
            'Solid session: `disconnected`, `expired`, and `error` mean that there is a previous session, but it is not active.',
    },
    userName: { control: 'text' },
    loginOngoing: { control: 'boolean' },
    syncStatus: { control: 'select', options: Object.values(SyncStatuses) },
    syncReady: { control: 'boolean', description: 'Whether data has been backed up to the Solid POD.' },
    localChangesCount: { control: { type: 'number', min: 0 } },
    syncError: { control: 'text' },
    setupStatus: { control: 'select', options: Object.values(SyncSetupStatuses) },
    setupOngoing: {
        control: 'boolean',
        description: 'Whether the setup has started and the first sync has not finished yet.',
    },
    setupPaused: {
        control: 'boolean',
        description: 'Whether the user paused the setup (it shows "Pausing..." while still syncing).',
    },
    setupDismissed: { control: 'boolean', description: 'Whether the user postponed the initial backup.' },
    setupError: { control: 'text' },
} satisfies ArgTypes<AccountStoryArgs>;

export function useAccountState(args: Partial<AccountStoryArgs>): void {
    const arg = <T extends keyof AccountStoryArgs>(name: T): AccountStoryArgs[T] =>
        args[name] ?? accountStoryArgs[name];

    watch(
        () => ({ ...args }),
        () => {
            const session = arg('session');
            const profile = SolidFake.fakeProfile(arg('userName'));
            const syncErrorMessage = arg('syncError');
            const setupErrorMessage = arg('setupError');

            AppFake.setState({ environment: arg('environment') });

            SolidFake.setState({ loginOngoing: arg('loginOngoing') });

            if (session === 'logged-in') {
                SolidFake.fakeState({ status: 'connected', user: profile, session: SolidFake.fakeSession(profile) });
            } else if (session === 'logged-out') {
                SolidFake.fakeState({ status: 'loggedOut', error: null });
            } else {
                SolidFake.fakeState({
                    status: 'disconnected',
                    reason: disconnectedReasons[session],
                    user: profile,
                    error:
                        session === 'error'
                            ? { kind: 'failed', error: `Could not connect to \`${profile.webId}\` (fake error).` }
                            : null,
                });
            }

            LocalFirstFake.setState({
                status: arg('syncStatus'),
                setupPhase: getSetupPhase(arg('syncReady'), arg('setupOngoing')),
                syncSetupStatus: arg('setupStatus'),
                localChangesCount: arg('localChangesCount'),
                syncError: syncErrorMessage ? new Error(syncErrorMessage) : null,
                setupPaused: arg('setupPaused'),
                setupDismissed: arg('setupDismissed'),
                setupError: setupErrorMessage ? new Error(setupErrorMessage) : null,
            });
        },
        { immediate: true },
    );
}
