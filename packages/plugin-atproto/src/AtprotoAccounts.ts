import { BrowserOAuthClient, buildAtprotoLoopbackClientMetadata, isLoopbackHost } from '@atproto/oauth-client-browser';
import type { OAuthClientMetadataInput, OAuthSession } from '@atproto/oauth-client-browser';
import type { CompleteSolidUserProfile } from '@noeldemartin/solid-utils';
import { fail } from '@noeldemartin/utils';
import { isXRPCError, publicStorageUrl, spaceStorageUrl, xrpcProcedure, xrpcQuery } from 'soukai-bis';
import type { AtprotoEngineAccounts, RecordLocation, SpaceConfig, XRPCFetch } from 'soukai-bis';

const PROFILE_COLLECTION = 'app.bsky.actor.profile';

export interface PublicRecord {
    uri: string;
    cid: string;
    value: unknown;
}

export interface AtprotoAccountsConfig {
    /** OAuth scopes requested on login. */
    scope: string;
    space: SpaceConfig;

    /** Path to the client metadata document, required everywhere other than loopback hosts (such as 127.0.0.1). */
    clientMetadataPath?: string;

    /** Service used to resolve handles, it'll receive the user's IP address and handle. */
    handleResolver: string;
    plcDirectoryUrl?: string;

    /** Allow using servers without https, only meant for development. */
    allowHttp?: boolean;
}

interface Identity {
    did: string;
    handle: string;
    pdsUrl: string;
}

export interface AccountSession {
    did: string;
    fetch: XRPCFetch;
}

declare module '@noeldemartin/solid-utils' {
    interface SolidUserProfileBase {
        handle?: string;
    }
}

export default class AtprotoAccounts implements AtprotoEngineAccounts {
    public onSessionDeleted?: (did: string) => unknown;

    private oauthClient?: Promise<BrowserOAuthClient>;
    private identities = new Map<string, Promise<Identity>>();
    private session: AccountSession | null = null;

    public constructor(private config: AtprotoAccountsConfig) {}

    public getOAuthClient(): Promise<BrowserOAuthClient> {
        return (this.oauthClient ??= this.createOAuthClient().catch((error) => {
            this.oauthClient = undefined;

            throw error;
        }));
    }

    public setSession(session: OAuthSession | null): void {
        this.session = session && {
            did: session.did,
            fetch: (path, init) => session.fetchHandler(path, init),
        };
    }

    public requireSession(): AccountSession {
        return this.session ?? fail('Not logged in to an atproto account');
    }

    public async getUserProfile(identifier: string): Promise<CompleteSolidUserProfile> {
        const { did, handle, pdsUrl } = await this.resolveIdentity(identifier);
        const record = await this.getPublicRecord({ did, collection: PROFILE_COLLECTION, rkey: 'self' });
        const profile = record?.value as { displayName?: string; avatar?: { ref?: { $link?: string } } } | undefined;
        const avatarCid = profile?.avatar?.ref?.$link;

        return {
            webId: did,
            name: profile?.displayName || handle,
            handle,
            avatarUrl: avatarCid
                ? `${pdsUrl}/xrpc/com.atproto.sync.getBlob?${new URLSearchParams({ did, cid: avatarCid })}`
                : undefined,
            shallow: false,
            storageUrls: [spaceStorageUrl(did, this.config.space), publicStorageUrl(did)],
            publicTypeIndexUrls: [],
            privateTypeIndexUrls: [],
            unauthorizedDocumentUrls: [],
            unreadableDocumentUrls: [],
            missingDocumentUrls: [],
            writableProfileUrl: null,
        };
    }

    public async getPublicRecord({ did, collection, rkey }: RecordLocation): Promise<PublicRecord | null> {
        try {
            return await xrpcQuery<PublicRecord>(await this.publicFetch(did), 'com.atproto.repo.getRecord', {
                repo: did,
                collection,
                rkey,
            });
        } catch (error) {
            if (isXRPCError(error, 'RecordNotFound')) {
                return null;
            }

            throw error;
        }
    }

    public async listPublicRecords(did: string, collection: string): Promise<PublicRecord[]> {
        const fetch = await this.publicFetch(did);
        const records: PublicRecord[] = [];
        let cursor: string | undefined;

        do {
            const page = await xrpcQuery<{ cursor?: string; records: PublicRecord[] }>(
                fetch,
                'com.atproto.repo.listRecords',
                { repo: did, collection, limit: 100, cursor },
            );

            records.push(...page.records);
            cursor = page.cursor;
        } while (cursor);

        return records;
    }

    /**
     * Publish a record in the user's repository, where anyone can read it.
     *
     * @param swapCid - CID of the record that will be replaced, or null if it shouldn't exist. This makes sure that
     * updating a record can't publish it again if it was deleted in the meantime.
     */
    public async putPublicRecord(
        collection: string,
        rkey: string,
        value: Record<string, unknown>,
        swapCid: string | null,
    ): Promise<void> {
        const { did, fetch } = this.requireSession();

        await xrpcProcedure(fetch, 'com.atproto.repo.putRecord', {
            repo: did,
            collection,
            rkey,
            record: { $type: collection, ...value },
            swapRecord: swapCid,
        });
    }

    public async deletePublicRecord(collection: string, rkey: string): Promise<void> {
        const { did, fetch } = this.requireSession();

        await xrpcProcedure(fetch, 'com.atproto.repo.deleteRecord', { repo: did, collection, rkey });
    }

    private async createOAuthClient(): Promise<BrowserOAuthClient> {
        return new BrowserOAuthClient({
            clientMetadata: await this.getClientMetadata(),
            responseMode: 'query',
            handleResolver: this.config.handleResolver,
            plcDirectoryUrl: this.config.plcDirectoryUrl,
            allowHttp: this.config.allowHttp,
            onSessionDeleted: (did) => this.onSessionDeleted?.(did),
        });
    }

    private async getClientMetadata(): Promise<OAuthClientMetadataInput> {
        const { hostname, origin } = globalThis.location;

        if (isLoopbackHost(hostname)) {
            return buildAtprotoLoopbackClientMetadata({
                scope: this.config.scope,
                redirect_uris: [`${origin.replace('//localhost', '//127.0.0.1')}/`],
            } as Parameters<typeof buildAtprotoLoopbackClientMetadata>[0]);
        }

        const response = await globalThis.fetch(
            this.config.clientMetadataPath ??
                fail('atproto accounts need a clientMetadataPath outside of loopback hosts'),
        );

        return response.json() as Promise<OAuthClientMetadataInput>;
    }

    private resolveIdentity(identifier: string): Promise<Identity> {
        const identity = this.identities.get(identifier) ?? this.fetchIdentity(identifier);

        this.identities.set(identifier, identity);
        identity.catch(() => this.identities.delete(identifier));

        return identity;
    }

    private async fetchIdentity(identifier: string): Promise<Identity> {
        const { identityResolver } = await this.getOAuthClient();
        const { did, didDoc, handle } = await identityResolver.resolve(identifier.trim().replace(/^@/, ''));
        const pds = didDoc.service?.find(
            ({ id }: { id: string }) => id === '#atproto_pds' || id === `${did}#atproto_pds`,
        );

        return {
            did,
            handle,
            pdsUrl:
                typeof pds?.serviceEndpoint === 'string'
                    ? pds.serviceEndpoint.replace(/\/$/, '')
                    : fail(`Could not find the PDS for '${identifier}'`),
        };
    }

    private async publicFetch(did: string): Promise<XRPCFetch> {
        const { pdsUrl } = await this.resolveIdentity(did);

        return (path, init) => globalThis.fetch(`${pdsUrl}${path}`, init);
    }
}
