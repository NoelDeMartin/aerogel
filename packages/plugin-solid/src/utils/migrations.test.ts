import { appNamespace } from '@aerogel/core';
import { migrateSolidPersistedState, migrateSolidProfilesStorage } from '@aerogel/plugin-solid/utils/migrations';
import { Storage } from '@noeldemartin/utils';
import { describe, expect, it } from 'vite-plus/test';

describe('Solid migrations', () => {
    const key = `${appNamespace()}:solid`;
    const fullProfile = {
        webId: 'https://alice.example/profile/card#me',
        shallow: false,
        storageUrls: ['https://alice.example/'],
        unauthorizedDocumentUrls: [],
        unreadableDocumentUrls: [],
        missingDocumentUrls: [],
        publicTypeIndexUrls: [],
        privateTypeIndexUrls: [],
        writableProfileUrl: null,
    };

    const shallowProfile = {
        webId: 'https://alice.example/profile/card#me',
        shallow: true,
        storageUrls: [],
        unauthorizedDocumentUrls: [],
        unreadableDocumentUrls: [],
        missingDocumentUrls: [],
        publicTypeIndexUrls: [],
        privateTypeIndexUrls: [],
        writableProfileUrl: null,
        oidcIssuerUrl: 'https://idp.example',
    };

    it('keeps complete legacy previousSession profiles and drops error', () => {
        // Arrange
        Storage.set(key, {
            autoReconnect: true,
            previousSession: {
                profile: fullProfile,
                authenticator: 'inrupt',
                loginUrl: 'https://alice.example',
                error: 'Old error',
            },
        });

        // Act
        migrateSolidPersistedState();

        // Assert
        expect(Storage.get(key)).toEqual({
            autoReconnect: true,
            previousSession: {
                profile: fullProfile,
                authenticator: 'inrupt',
                loginUrl: 'https://alice.example',
            },
        });

        // Act - Repeat
        migrateSolidPersistedState();

        // Assert - Repeat
        expect(Storage.get(key)).toEqual({
            autoReconnect: true,
            previousSession: {
                profile: fullProfile,
                authenticator: 'inrupt',
                loginUrl: 'https://alice.example',
            },
        });
    });

    it('drops legacy previousSession with shallow profile', () => {
        // Arrange
        Storage.set(key, {
            autoReconnect: true,
            previousSession: {
                profile: shallowProfile,
                authenticator: 'uvdsl',
                loginUrl: 'https://alice.example',
                error: "We didn't hear back",
            },
        });

        // Act
        migrateSolidPersistedState();

        // Assert
        expect(Storage.get(key)).toEqual({
            autoReconnect: true,
            previousSession: null,
        });
    });

    it('drops legacy previousSession without profile', () => {
        // Arrange
        Storage.set(key, {
            autoReconnect: true,
            previousSession: {
                authenticator: 'uvdsl',
                loginUrl: 'https://alice.example',
                error: "We didn't hear back",
            },
        });

        // Act
        migrateSolidPersistedState();

        // Assert
        expect(Storage.get(key)).toEqual({
            autoReconnect: true,
            previousSession: null,
        });
    });

    it('is a no-op on fresh storage', () => {
        migrateSolidPersistedState();

        expect(Storage.has(key)).toBe(false);
    });

    it('removes persisted profiles', () => {
        // Arrange
        Storage.set(key, {
            autoReconnect: true,
            profiles: { [fullProfile.webId]: fullProfile },
            staleProfiles: [],
        });

        // Act
        migrateSolidProfilesStorage();

        // Assert
        expect(Storage.get(key)).toEqual({ autoReconnect: true, staleProfiles: [] });
    });
});
