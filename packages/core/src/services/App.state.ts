import type { Plugin } from '@aerogel/core/plugins/Plugin';
import { defineServiceState } from '@aerogel/core/services/utils';
import type { AppSetting } from '@aerogel/core/utils/settings';
import { getEnv } from '@noeldemartin/utils';
import Aerogel from 'virtual:aerogel';
import type { App } from 'vue';

export default defineServiceState({
    name: 'app',
    persist: ['devMode', 'lastVersion', 'migratedVersion'],
    initialState: () => ({
        plugins: {} as Record<string, Plugin>,
        instance: null as App | null,
        environment: getEnv() ?? 'development',
        version: Aerogel.version,
        lastVersion: null as string | null,
        migratedVersion: null as string | null,
        sourceUrl: Aerogel.sourceUrl,
        settings: [] as AppSetting[],
        settingsFullscreenOnMobile: false,
        devMode: false,
    }),
    computed: {
        development: (state) => state.environment === 'development',
        staging: (state) => state.environment === 'staging',
        testing: (state) => state.environment === 'test' || state.environment === 'testing',
        versionName(state): string {
            if (this.development) {
                return 'dev.' + Aerogel.sourceHash.toString().substring(0, 7);
            }

            if (this.staging) {
                return 'staging.' + Aerogel.sourceHash.toString().substring(0, 7);
            }

            return `v${state.version}`;
        },
        versionUrl(state): string | undefined {
            if (!state.sourceUrl) {
                return;
            }

            return (
                state.sourceUrl +
                (this.development || this.staging ? `/tree/${Aerogel.sourceHash}` : `/releases/tag/${this.versionName}`)
            );
        },
    },
});
