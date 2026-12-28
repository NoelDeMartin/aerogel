import { translateWithDefault } from '@aerogel/core';
import type { AccountBackend } from '@aerogel/plugin-solid';
import { AtprotoEngine, TypeIndex, getSyncApplicationModels, getSyncModelRemoteContainerUrl } from 'soukai-bis';
import type { AtprotoEngineConfig, ModelWithUrl } from 'soukai-bis';

import AtprotoAccounts from './AtprotoAccounts';
import type { AtprotoAccountsConfig } from './AtprotoAccounts';
import AtprotoAuthenticator from './AtprotoAuthenticator';

export * from './AtprotoAccounts';
export { AtprotoAccounts, AtprotoAuthenticator };

export type AtprotoConfig = AtprotoAccountsConfig & Pick<AtprotoEngineConfig, 'publicRecords'>;

export interface AtprotoBackend extends AccountBackend {
    accounts: AtprotoAccounts;
}

/**
 * Use atproto accounts instead of Solid PODs: solid({ backend: atproto({ ... }) })
 */
export function atproto(config: AtprotoConfig): AtprotoBackend {
    const accounts = new AtprotoAccounts(config);

    return {
        accounts,
        authenticator: new AtprotoAuthenticator(accounts),
        engine: new AtprotoEngine({ accounts, space: config.space, publicRecords: config.publicRecords }),
        getMessages: () => ({
            loginInfo: translateWithDefault(
                'atproto.logIn.info',
                'Log in with your [Atmosphere account](https://atproto.com) (such as Bluesky) to keep data safe across devices.',
            ),
            learnMore: translateWithDefault('atproto.logIn.learnMore', 'Who can see my data?'),
            learnMoreInfo: translateWithDefault(
                'atproto.logIn.learnMoreInfo',
                "Your data is stored in a private space in your account, and it isn't included in your public " +
                    'repository. Only you and the apps you authorize can read it.\n\n' +
                    "However, it isn't end-to-end encrypted. So whoever runs the server hosting your account " +
                    'could also access it.',
            ),
            loginLabel: translateWithDefault('atproto.logIn.label', 'Handle'),
            loginPlaceholder: translateWithDefault('atproto.logIn.placeholder', 'me.bsky.social'),
        }),
        getUserProfile: (identifier) => accounts.getUserProfile(identifier),
        async findPrivateTypeIndexes(user) {
            // Collections already declare what they contain, so there is nothing to look up or register.
            const url = `${user.storageUrls[0]}type-index`;
            const typeIndex = await TypeIndex.fromJsonLD({
                '@context': { '@vocab': 'http://www.w3.org/ns/solid/terms#' },
                '@graph': [
                    { '@id': url, '@type': 'TypeIndex' },
                    ...getSyncApplicationModels()
                        .filter(({ registration }) => registration)
                        .map((syncModel) => ({
                            '@id': `${url}#${syncModel.model.modelName}`,
                            '@type': 'TypeRegistration',
                            forClass: syncModel.model.getRDFClasses().map((rdfClass) => ({ '@id': rdfClass })),
                            instanceContainer: { '@id': getSyncModelRemoteContainerUrl(syncModel, user) },
                        })),
                ],
            } as never).find(url);

            return typeIndex ? [typeIndex as ModelWithUrl<TypeIndex>] : [];
        },
    };
}
