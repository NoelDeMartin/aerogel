import type { CompleteSolidUserProfile, ShallowSolidUserProfile } from '@noeldemartin/solid-utils';

export const webId = 'https://alice.example/profile/card#me';
export const otherWebId = 'https://bob.example/profile/card#me';

export const fullProfile: CompleteSolidUserProfile = {
    webId,
    shallow: false,
    unauthorizedDocumentUrls: [],
    unreadableDocumentUrls: [],
    missingDocumentUrls: [],
    storageUrls: ['https://alice.example/'],
    writableProfileUrl: 'https://alice.example/profile/card',
    name: 'Alice',
    publicTypeIndexUrls: [],
    privateTypeIndexUrls: ['https://alice.example/settings/privateTypeIndex'],
};

export const shallowProfile: ShallowSolidUserProfile = {
    webId,
    shallow: true,
    unauthorizedDocumentUrls: [],
    unreadableDocumentUrls: [],
    missingDocumentUrls: [],
    storageUrls: [],
    publicTypeIndexUrls: [],
    privateTypeIndexUrls: [],
    writableProfileUrl: null,
    oidcIssuerUrl: 'https://idp.example',
};
