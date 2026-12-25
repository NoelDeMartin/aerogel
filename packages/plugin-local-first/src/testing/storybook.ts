import { AppFake } from '@aerogel/core';
import type { CustomSync } from '@aerogel/plugin-local-first/services/LocalFirst';
import LocalFirstFake from '@aerogel/plugin-local-first/services/LocalFirst.fake';
import { SolidFake } from '@aerogel/plugin-solid';
import { range } from '@noeldemartin/utils';
import type { ArgTypes } from '@storybook/vue3-vite';
import { SyncSetupStatuses, SyncStatuses } from 'soukai-bis';
import type { SyncSetupPhase, SyncSetupStatus, SyncStatus } from 'soukai-bis';
import { computed, onUnmounted, ref, watch } from 'vue';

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

function createStoryCustomSync(args: CustomSyncsStoryArgs): CustomSync {
    const status = ref(args.customSyncStatus);

    return {
        status: computed(() => {
            if (status.value === 'idle') {
                return null;
            }

            const paused = status.value === 'paused';

            return {
                label: paused ? 'Recipes synchronization paused' : args.customSyncLabel,
                details: args.customSyncDetails,
                progress: args.customSyncProgress,
                paused,
            };
        }),
        pause: () => (status.value = 'paused'),
        resume: () => (status.value = 'running'),
        stop: () => (status.value = 'idle'),
        advancedOption: {
            langKey: 'Synchronize recipes on startup',
            enabled: ref(true),
        },
    };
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
    syncPaused: boolean;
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
    syncPaused: false,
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
    syncPaused: { control: 'boolean', description: 'Whether the user paused the synchronization.' },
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
                syncPaused: arg('syncPaused'),
                setupPaused: arg('setupPaused'),
                setupDismissed: arg('setupDismissed'),
                setupError: setupErrorMessage ? new Error(setupErrorMessage) : null,
            });
        },
        { immediate: true },
    );
}

export const CustomSyncStoryStatuses = ['idle', 'running', 'paused'] as const;

export type CustomSyncStoryStatus = (typeof CustomSyncStoryStatuses)[number];

export interface CustomSyncsStoryArgs {
    customSyncs: number;
    customSyncStatus: CustomSyncStoryStatus;
    customSyncLabel: string;
    customSyncDetails: string;
    customSyncProgress: number;
}

export const customSyncsStoryArgs: CustomSyncsStoryArgs = {
    customSyncs: 0,
    customSyncStatus: 'idle',
    customSyncLabel: 'Synchronizing recipes...',
    customSyncDetails: '3 of 12 recipes',
    customSyncProgress: 0.25,
};

export const customSyncsStoryArgTypes = {
    customSyncs: {
        control: { type: 'number', min: 0 },
        description: 'Number of syncs specific to the app, configured with the `syncs` option of the plugin.',
    },
    customSyncStatus: { control: 'inline-radio', options: CustomSyncStoryStatuses },
    customSyncLabel: { control: 'text' },
    customSyncDetails: { control: 'text' },
    customSyncProgress: { control: { type: 'range', min: 0, max: 1, step: 0.05 } },
} satisfies ArgTypes<CustomSyncsStoryArgs>;

export function useCustomSyncsState(args: CustomSyncsStoryArgs): void {
    watch(
        [() => args.customSyncs, () => args.customSyncStatus],
        () => (LocalFirstFake.customSyncs = range(args.customSyncs).map(() => createStoryCustomSync(args))),
        { immediate: true },
    );

    onUnmounted(() => (LocalFirstFake.customSyncs = []));
}
