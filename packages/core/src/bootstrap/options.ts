import type { UpgradeMigrations } from '@aerogel/core/bootstrap/migrations';
import type { AerogelModule } from '@aerogel/core/modules';
import type { Plugin } from '@aerogel/core/plugins';
import type { EnvConfig } from '@aerogel/core/utils/env';
import type { App } from 'vue';

export interface AerogelOptions {
    env?: EnvConfig;
    modules?: AerogelModule[];
    plugins?: Plugin[];
    migrations?: UpgradeMigrations;
    install?(app: App): void | Promise<void>;
    resolvePreviousVersion?(): string | null | Promise<string | null>;
}
