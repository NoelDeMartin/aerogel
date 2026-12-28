import type Authenticator from '@aerogel/plugin-solid/auth/Authenticator';
import type { CompleteSolidUserProfile } from '@noeldemartin/solid-utils';
import type { ModelWithUrl, RemoteEngine, TypeIndex } from 'soukai-bis';

export interface AccountBackendMessages {
    loginInfo: string;
    learnMore: string;
    learnMoreInfo: string;
    loginLabel: string;
    loginPlaceholder: string;
}

/**
 * Replaces everything that depends on having a Solid POD, for accounts using other protocols.
 */
export default interface AccountBackend {
    authenticator: Authenticator;
    engine: RemoteEngine;

    /** Copy for the login form, in Markdown. */
    getMessages(): AccountBackendMessages;
    getUserProfile(identifier: string): Promise<CompleteSolidUserProfile | null>;
    findPrivateTypeIndexes(user: CompleteSolidUserProfile): Promise<ModelWithUrl<TypeIndex>[]>;
}
