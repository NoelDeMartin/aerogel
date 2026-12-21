import { Events, NetworkCache, UI } from '@aerogel/core';
import FakeAuthenticator from '@aerogel/plugin-solid/auth/authenticators/FakeAuthenticator';
import ProfileEditModal from '@aerogel/plugin-solid/components/ProfileEditModal.vue';
import type { CompleteSolidUserProfile } from '@noeldemartin/solid-utils';
import { FakeResponse, FakeServer } from '@noeldemartin/testing';
import { setRemoteEngine } from 'soukai-bis';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { SolidService } from './Solid';

describe('Solid profile', () => {
    const webId = 'https://alice.example/profile/card#me';
    const profileUrl = 'https://alice.example/profile/card';
    const profileContainerUrl = 'https://alice.example/profile/';
    const storageUrl = 'https://alice.example/';
    const managedAvatarUrl = 'https://alice.example/profile/avatar.png';
    const rootAclUrl = 'https://alice.example/.acl';
    const rootAclTurtle = `
        @prefix acl: <http://www.w3.org/ns/auth/acl#> .

        <#owner>
            a acl:Authorization ;
            acl:agent <${webId}> ;
            acl:default <${storageUrl}> ;
            acl:mode acl:Read, acl:Write, acl:Control .
    `;

    let solid: SolidService;

    beforeEach(() => {
        vi.spyOn(globalThis, 'fetch').mockImplementation((...args) => FakeServer.fetch(...args));

        solid = new SolidService();
        solid.setState({
            status: 'connected',
            session: { user: makeProfile(), loginUrl: webId, authenticator: new FakeAuthenticator() },
        });
        setRemoteEngine(solid.requireEngine());
        vi.spyOn(solid, 'refreshUserProfile').mockResolvedValue(undefined);
    });

    it('does nothing when nothing changed', async () => {
        // Arrange
        FakeServer.respondOnce(profileUrl, FakeResponse.success(profileTurtle(), { 'Content-Type': 'text/turtle' }));

        // Act
        await solid.updateProfile({ name: '  Alice  ' });

        // Assert
        expect(FakeServer.getRequests()).toHaveLength(1);
        expect(solid.refreshUserProfile).not.toHaveBeenCalled();
    });

    it('updates display name with a single SPARQL PATCH', async () => {
        // Arrange
        FakeServer.respondOnce(profileUrl, FakeResponse.success(profileTurtle(), { 'Content-Type': 'text/turtle' }));
        FakeServer.respondOnce(profileUrl, FakeResponse.success());

        // Act
        await solid.updateProfile({ name: 'Alice Cooper' });

        // Assert
        const requests = FakeServer.getRequests();

        expect(requests).toHaveLength(2);
        expect(requests[1]?.method).toBe('PATCH');
        expect(requests[1]?.body).toContain('Alice Cooper');
        expect(solid.refreshUserProfile).toHaveBeenCalledTimes(1);
    });

    it('overwrites managed avatar with PUT when extension matches and updates cache', async () => {
        // Arrange
        const emitSpy = vi.spyOn(Events.requireInstance(), 'emit');
        const file = new File(['new-avatar-bytes'], 'my-photo.PNG', { type: 'image/png' });

        FakeServer.respondOnce(profileUrl, FakeResponse.success(profileTurtle(), { 'Content-Type': 'text/turtle' }));
        FakeServer.respondOnce(managedAvatarUrl, FakeResponse.success());
        mockPublicAclCreation(managedAvatarUrl);

        // Act
        await solid.updateProfile({ avatar: file });

        // Assert
        expect(FakeServer.getRequest('PUT', managedAvatarUrl)).not.toBeNull();
        expect(FakeServer.getRequest('DELETE', managedAvatarUrl)).toBeNull();
        expect(await (await NetworkCache.get(managedAvatarUrl))?.text()).toBe('new-avatar-bytes');
        expect(emitSpy).toHaveBeenCalledWith('solid:file-updated', { url: managedAvatarUrl });
    });

    it('uploads new avatar with different extension and deletes previous managed avatar', async () => {
        // Arrange
        const newAvatarUrl = 'https://alice.example/profile/avatar.jpg';
        const file = new File(['jpg-bytes'], 'portrait.JPG', { type: 'image/jpeg' });

        FakeServer.respondOnce(profileUrl, FakeResponse.success(profileTurtle(), { 'Content-Type': 'text/turtle' }));
        FakeServer.respondOnce(newAvatarUrl, FakeResponse.created());
        mockPublicAclCreation(newAvatarUrl);
        FakeServer.respondOnce(profileUrl, FakeResponse.success());
        FakeServer.respondOnce(managedAvatarUrl, FakeResponse.success());

        // Act
        await solid.updateProfile({ avatar: file });

        // Assert
        expect(FakeServer.getRequest('PUT', newAvatarUrl)).not.toBeNull();
        expect(FakeServer.getRequest('DELETE', managedAvatarUrl)).not.toBeNull();
        expect(solid.refreshUserProfile).toHaveBeenCalledTimes(1);
    });

    it('removes managed avatar from profile and deletes file', async () => {
        // Arrange
        const emitSpy = vi.spyOn(Events.requireInstance(), 'emit');

        await NetworkCache.store(managedAvatarUrl, new Response('old-bytes'));
        FakeServer.respondOnce(profileUrl, FakeResponse.success(profileTurtle(), { 'Content-Type': 'text/turtle' }));
        FakeServer.respondOnce(profileUrl, FakeResponse.success());
        FakeServer.respondOnce(managedAvatarUrl, FakeResponse.success());

        // Act
        await solid.updateProfile({ avatar: null });

        // Assert
        expect(FakeServer.getRequest('DELETE', managedAvatarUrl)).not.toBeNull();
        expect(await NetworkCache.get(managedAvatarUrl)).toBeNull();
        expect(emitSpy).toHaveBeenCalledWith('solid:file-deleted', { url: managedAvatarUrl });
        expect(solid.refreshUserProfile).toHaveBeenCalledTimes(1);
    });

    it('does not delete unmanaged avatar files outside the managed avatar path', async () => {
        // Arrange
        const personalPhotoUrl = 'https://alice.example/photos/wedding.jpg';

        solid.setState({
            session: { user: makeProfile(personalPhotoUrl), loginUrl: webId, authenticator: new FakeAuthenticator() },
            previousSession: null,
            profiles: {},
        });

        FakeServer.respondOnce(
            profileUrl,
            FakeResponse.success(profileTurtle(personalPhotoUrl), { 'Content-Type': 'text/turtle' }),
        );
        FakeServer.respondOnce(profileUrl, FakeResponse.success());

        // Act
        await solid.updateProfile({ avatar: null });

        // Assert
        expect(FakeServer.getRequest('DELETE', personalPhotoUrl)).toBeNull();
        expect(solid.refreshUserProfile).toHaveBeenCalledTimes(1);
    });

    it('opens ProfileEditModal when logged in', async () => {
        // Arrange
        const modalSpy = vi.spyOn(UI.requireInstance(), 'modal').mockResolvedValue({ dismissed: false });

        // Act
        await solid.editProfile();

        // Assert
        expect(modalSpy).toHaveBeenCalledWith(ProfileEditModal, { user: makeProfile() });
    });

    it('prompts to reconnect when disconnected', async () => {
        // Arrange
        solid.setState({
            status: 'disconnected',
            disconnectedReason: 'login-required',
            session: null,
            previousSession: { profile: makeProfile(), loginUrl: webId, authenticator: 'uvdsl' },
        });

        const confirmSpy = vi.spyOn(UI.requireInstance(), 'confirm').mockResolvedValue(true as never);
        const reconnectSpy = vi.spyOn(solid, 'reconnect').mockResolvedValue(undefined);

        // Act
        await solid.editProfile();

        // Assert
        expect(confirmSpy).toHaveBeenCalledTimes(1);
        expect(reconnectSpy).toHaveBeenCalledWith({ force: true });
    });

    function profileTurtle(avatarUrl = managedAvatarUrl): string {
        return `
            @prefix foaf: <http://xmlns.com/foaf/0.1/> .
            @prefix vcard: <http://www.w3.org/2006/vcard/ns#> .

            <#me>
                a foaf:Person ;
                foaf:name "Alice" ;
                vcard:fn "Alice" ;
                foaf:img <${avatarUrl}> .
        `;
    }

    function makeProfile(avatarUrl = managedAvatarUrl): CompleteSolidUserProfile {
        return {
            webId,
            name: 'Alice',
            avatarUrl,
            writableProfileUrl: profileUrl,
            storageUrls: [storageUrl],
            shallow: false,
            unauthorizedDocumentUrls: [],
            unreadableDocumentUrls: [],
            missingDocumentUrls: [],
            publicTypeIndexUrls: [],
            privateTypeIndexUrls: [],
        };
    }

    function mockPublicAclCreation(avatarUrl: string): void {
        const avatarAclUrl = `${avatarUrl}.acl`;

        FakeServer.respondOnce(avatarUrl, FakeResponse.success(undefined, { Link: `<${avatarAclUrl}>; rel="acl"` }));
        FakeServer.respondOnce(avatarAclUrl, FakeResponse.notFound());
        FakeServer.respondOnce(
            profileContainerUrl,
            FakeResponse.success(undefined, { Link: '<https://alice.example/profile/.acl>; rel="acl"' }),
        );
        FakeServer.respondOnce('https://alice.example/profile/.acl', FakeResponse.notFound());
        FakeServer.respondOnce(storageUrl, FakeResponse.success(undefined, { Link: `<${rootAclUrl}>; rel="acl"` }));
        FakeServer.respondOnce(rootAclUrl, FakeResponse.success(rootAclTurtle, { 'Content-Type': 'text/turtle' }));
        FakeServer.respondOnce(avatarAclUrl, FakeResponse.notFound());
        FakeServer.respondOnce(avatarAclUrl, FakeResponse.created());
        FakeServer.respondOnce(
            avatarUrl,
            FakeResponse.success(undefined, {
                Link: `<${avatarAclUrl}>; rel="acl"`,
                'WAC-Allow': 'user="read write append control",public="read"',
            }),
        );
        FakeServer.respondOnce(avatarAclUrl, FakeResponse.success(rootAclTurtle, { 'Content-Type': 'text/turtle' }));
    }
});
