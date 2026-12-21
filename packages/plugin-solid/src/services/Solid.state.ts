import { defineServiceState, translateWithDefault } from '@aerogel/core';
import type { ErrorSource } from '@aerogel/core';
import type { AuthenticatorName } from '@aerogel/plugin-solid/auth';
import type { AuthSession } from '@aerogel/plugin-solid/auth/Authenticator';
import type {
    SolidDisconnectedReason,
    SolidSessionError,
    SolidSessionState,
    SolidSessionStatus,
} from '@aerogel/plugin-solid/auth/state';
import type { CompleteSolidUserProfile, Fetch, SolidUserProfile } from '@noeldemartin/solid-utils';
import { urlParse } from '@noeldemartin/utils';

export const DEFAULT_STATE = { autoReconnect: true };

export interface PreviousSolidSession {
    profile: CompleteSolidUserProfile;
    authenticator: AuthenticatorName;
    loginUrl: string;
}

export interface PendingSolidLogin {
    authenticator: AuthenticatorName;
    loginUrl?: string;
    kind: 'login' | 'restore';
    askForCredentials?: boolean;
}

export default defineServiceState({
    name: 'solid',
    persist: ['autoReconnect', 'dismissed', 'previousSession', 'pendingLogin', 'profiles', 'staleProfiles'],
    initialState: () => ({
        autoReconnect: DEFAULT_STATE.autoReconnect,
        dismissed: false,
        status: 'unknown' as SolidSessionStatus,
        disconnectedReason: null as SolidDisconnectedReason | null,
        sessionError: null as SolidSessionError | null,
        loginOngoing: false,
        loginStale: false,
        preferredAuthenticator: null as AuthenticatorName | null,
        previousSession: null as PreviousSolidSession | null,
        pendingLogin: null as PendingSolidLogin | null,
        profiles: {} as Record<string, SolidUserProfile>,
        session: null as AuthSession | null,
        staleProfiles: [] as string[],
    }),
    computed: {
        sessionState(state): SolidSessionState {
            if (state.status === 'connected' && state.session) {
                return {
                    status: 'connected',
                    user: state.session.user,
                    session: state.session,
                };
            }

            if (state.status === 'disconnected' && state.disconnectedReason && state.previousSession) {
                return {
                    status: 'disconnected',
                    reason: state.disconnectedReason,
                    user: state.previousSession.profile,
                    error: state.sessionError,
                };
            }

            if (state.status === 'connecting') {
                return { status: 'connecting' };
            }

            if (state.status === 'loggedOut') {
                return {
                    status: 'loggedOut',
                    error: state.sessionError,
                };
            }

            return { status: 'unknown' };
        },
        user: (state) => state.session?.user ?? state.previousSession?.profile ?? null,
        authenticator: (state) => state.session?.authenticator ?? null,
        fetch(): Fetch {
            return this.authenticator?.getAuthenticatedFetch() ?? globalThis.fetch.bind(globalThis);
        },
        error(state): ErrorSource {
            if (!state.sessionError) {
                return null;
            }

            if (state.sessionError.kind === 'unanswered') {
                const loginUrl = state.sessionError.loginUrl || state.previousSession?.loginUrl;
                const domain = (loginUrl ? urlParse(loginUrl)?.domain : null) || loginUrl || 'the identity provider';

                return translateWithDefault(
                    'solid.stuckConnecting',
                    "We didn't hear back from the identity provider at `{domain}`, maybe try reconnecting?",
                    { domain },
                );
            }

            return state.sessionError.error;
        },
    },
});
