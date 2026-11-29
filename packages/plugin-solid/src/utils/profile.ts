import { Events, NetworkCache } from '@aerogel/core';
import { fileResponse } from '@aerogel/plugin-solid/utils/files';
import {
    RDFLiteral,
    RDFNamedNode,
    RDFQuad,
    SolidDocumentPermissions,
    SparqlUpdate,
    UnsupportedAuthorizationProtocol,
    deleteSolidDocument,
    expandIRI,
    fetchSolidDocument,
    updateSolidDocument,
    uploadSolidFile,
} from '@noeldemartin/solid-utils';
import type { CompleteSolidUserProfile, Fetch } from '@noeldemartin/solid-utils';
import { isDevelopment, isInstanceOf, requireUrlParentDirectory, silenced, urlRoute } from '@noeldemartin/utils';
import { Resource } from 'soukai-bis';

const FOAF_NAME = new RDFNamedNode(expandIRI('foaf:name'));
const FOAF_IMG = new RDFNamedNode(expandIRI('foaf:img'));
const VCARD_FN = new RDFNamedNode(expandIRI('vcard:fn'));
const VCARD_HAS_PHOTO = new RDFNamedNode(expandIRI('vcard:hasPhoto'));
const MANAGED_AVATAR_PATTERN = /^avatar(\.[^./]+)?$/;

function avatarFilename(file: File): string {
    const extensionIndex = file.name.lastIndexOf('.');
    const extension =
        extensionIndex > 0 && extensionIndex < file.name.length - 1
            ? file.name.slice(extensionIndex).toLowerCase()
            : '';

    return `avatar${extension}`;
}

function isManagedAvatarUrl(url: string, containerUrl: string): boolean {
    if (!url.startsWith(containerUrl)) {
        return false;
    }

    return MANAGED_AVATAR_PATTERN.test(url.slice(containerUrl.length));
}

async function makePubliclyReadable(url: string): Promise<void> {
    try {
        await new Resource({ url }, { exists: true }).updatePublicPermissions([SolidDocumentPermissions.Read]);
    } catch (error) {
        if (!isInstanceOf(error, UnsupportedAuthorizationProtocol)) {
            throw error;
        }

        if (isDevelopment()) {
            // oxlint-disable-next-line no-console
            console.warn(`Avatar at ${url} could not be made public (${error.protocol})`);
        }
    }
}

async function uploadAvatar(url: string, file: File, fetch: Fetch): Promise<void> {
    await uploadSolidFile(url, file, { fetch });
    await makePubliclyReadable(url);
    await NetworkCache.store(url, fileResponse(file));
    await Events.emit('solid:file-updated', { url });
}

async function deleteAvatar(url: string, fetch: Fetch): Promise<void> {
    await silenced(deleteSolidDocument(url, { fetch }));
    await NetworkCache.delete(url);
    await Events.emit('solid:file-deleted', { url });
}

function applyNameUpdate(
    sparqlUpdate: SparqlUpdate,
    subject: RDFNamedNode,
    currentName: string | undefined,
    nextName: string | undefined,
): void {
    if (nextName === undefined) {
        return;
    }

    const trimmedName = nextName.trim();

    if (trimmedName === (currentName ?? '').trim()) {
        return;
    }

    sparqlUpdate.delete(subject, VCARD_FN).delete(subject, FOAF_NAME);

    if (trimmedName) {
        sparqlUpdate.insert(new RDFQuad(subject, FOAF_NAME, new RDFLiteral(trimmedName)));
    }
}

export interface ProfileUpdates {
    name?: string;
    avatar?: File | null;
}

export async function updateSolidProfile(
    user: CompleteSolidUserProfile,
    updates: ProfileUpdates,
    fetch: Fetch,
): Promise<boolean> {
    const profileUrl = user.writableProfileUrl ?? urlRoute(user.webId);
    const containerUrl = requireUrlParentDirectory(profileUrl);
    const document = await fetchSolidDocument(profileUrl, { fetch });
    const subject = new RDFNamedNode(user.webId);
    const sparqlUpdate = new SparqlUpdate(document);
    let previousAvatarToDelete: string | null = null;
    let uploadedAvatarUrl: string | null = null;

    applyNameUpdate(sparqlUpdate, subject, user.name, updates.name);

    if (updates.avatar instanceof File) {
        const url = `${containerUrl}${avatarFilename(updates.avatar)}`;

        await uploadAvatar(url, updates.avatar, fetch);

        uploadedAvatarUrl = url;
        previousAvatarToDelete = user.avatarUrl ?? null;

        sparqlUpdate
            .delete(subject, VCARD_HAS_PHOTO)
            .delete(subject, FOAF_IMG)
            .insert(new RDFQuad(subject, FOAF_IMG, new RDFNamedNode(url)));
    } else if (updates.avatar === null && user.avatarUrl) {
        previousAvatarToDelete = user.avatarUrl;

        sparqlUpdate.delete(subject, VCARD_HAS_PHOTO).delete(subject, FOAF_IMG);
    }

    const hasDocumentChanges = sparqlUpdate.inserts.length > 0 || sparqlUpdate.deletes.length > 0;

    if (hasDocumentChanges) {
        await updateSolidDocument(profileUrl, sparqlUpdate, { fetch });
    }

    if (
        previousAvatarToDelete &&
        previousAvatarToDelete !== uploadedAvatarUrl &&
        isManagedAvatarUrl(previousAvatarToDelete, containerUrl)
    ) {
        await deleteAvatar(previousAvatarToDelete, fetch);
    }

    return hasDocumentChanges;
}
