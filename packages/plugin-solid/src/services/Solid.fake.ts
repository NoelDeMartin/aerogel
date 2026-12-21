import type { AuthSession } from '@aerogel/plugin-solid/auth/Authenticator';
import FakeAuthenticator from '@aerogel/plugin-solid/auth/authenticators/FakeAuthenticator';
import type { SolidSessionState } from '@aerogel/plugin-solid/auth/state';
import type { ProfileUpdates } from '@aerogel/plugin-solid/utils/profile';
import type { CompleteSolidUserProfile } from '@noeldemartin/solid-utils';
import { facade, stringToSlug } from '@noeldemartin/utils';

import { SolidService } from './Solid';

export class FakeSolidService extends SolidService {
    private fakeAuthenticator = new FakeAuthenticator();

    constructor() {
        super();

        this.fakeAuthenticator.name = 'inrupt';
    }

    public fakeProfile(
        name = 'Alice Cooper',
        overrides: Partial<CompleteSolidUserProfile> = {},
    ): CompleteSolidUserProfile {
        const domain = `${stringToSlug(name) || 'anonymous'}.example`;

        return {
            name: name || undefined,
            webId: `https://${domain}/profile/card#me`,
            storageUrls: [`https://${domain}/`],
            shallow: false,
            unauthorizedDocumentUrls: [],
            unreadableDocumentUrls: [],
            missingDocumentUrls: [],
            publicTypeIndexUrls: [],
            privateTypeIndexUrls: [],
            writableProfileUrl: null,
            ...overrides,
        };
    }

    public fakeSession(profile: CompleteSolidUserProfile): AuthSession {
        return { user: profile, loginUrl: profile.webId, authenticator: this.fakeAuthenticator };
    }

    public fakeState(next: SolidSessionState): void {
        if (next.status === 'disconnected') {
            this.setState({
                previousSession: {
                    profile: next.user,
                    loginUrl: next.user.webId,
                    authenticator: this.fakeAuthenticator.name,
                },
            });
            this.transition(next);

            return;
        }

        this.transition(next, { clearPersisted: next.status === 'loggedOut' });
    }

    public override async updateProfile(updates: ProfileUpdates): Promise<void> {
        if (!this.isLoggedIn()) {
            return;
        }

        const current = this.session.user;
        const name = updates.name !== undefined ? updates.name.trim() || undefined : current.name;
        const avatarUrl =
            updates.avatar === null
                ? undefined
                : updates.avatar instanceof File
                  ? URL.createObjectURL(updates.avatar)
                  : current.avatarUrl;
        const updatedUser: CompleteSolidUserProfile = { ...current, name, avatarUrl };

        this.transition({
            status: 'connected',
            user: updatedUser,
            session: { ...this.session, user: updatedUser },
        });
    }

    public override async logout(): Promise<void> {
        // Logging out is not supported.
    }

    protected override async boot(): Promise<void> {
        // Previous sessions are not restored.
    }

    protected override async attemptLogin(): Promise<boolean> {
        // Logging in is not supported.

        return false;
    }
}

export default facade(FakeSolidService);
