import type { ErrorSource } from '@aerogel/core';
import type { AuthSession } from '@aerogel/plugin-solid/auth/Authenticator';
import type { CompleteSolidUserProfile } from '@noeldemartin/solid-utils';

export type SolidDisconnectedReason =
    | 'started-offline'
    | 'pod-unreachable'
    | 'provider-unreachable'
    | 'account-mismatch'
    | 'session-expired'
    | 'login-required';

export type SolidSessionError = { kind: 'unanswered'; loginUrl?: string } | { kind: 'failed'; error: ErrorSource };

export type SolidSessionState =
    | { status: 'unknown' }
    | { status: 'loggedOut'; error: SolidSessionError | null }
    | { status: 'connecting' }
    | { status: 'connected'; user: CompleteSolidUserProfile; session: AuthSession }
    | {
          status: 'disconnected';
          reason: SolidDisconnectedReason;
          user: CompleteSolidUserProfile;
          error: SolidSessionError | null;
      };

export type SolidSessionStatus = SolidSessionState['status'];
