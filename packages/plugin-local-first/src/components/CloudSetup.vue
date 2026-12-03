<template>
    <div v-if="$cloud.setupOngoing || $cloud.setupPending" class="grid grow place-items-center p-8">
        <div class="flex w-full max-w-md flex-col items-center gap-4 text-center">
            <slot name="icon" :ongoing="$cloud.setupOngoing">
                <IconCloudUpload class="text-primary-600 size-16" />
            </slot>
            <h1 class="text-2xl font-semibold">
                {{
                    $cloud.setupOngoing
                        ? $td('cloud.setup.ongoing.title', 'Backing up your data')
                        : $td('cloud.setup.title', 'Back up your data')
                }}
            </h1>

            <CloudSetupConfig v-if="!$cloud.setupOngoing" />
            <Markdown
                v-else-if="$solid.loginOngoing"
                lang-key="cloud.info.reconnecting"
                lang-default="Reconnecting..."
            />
            <template v-else-if="!$solid.isLoggedIn()">
                <Markdown
                    lang-key="cloud.setup.ongoing.disconnected"
                    lang-default="The backup of your data was interrupted, reconnect to your account in order to finish it."
                />
                <Button @click="$solid.reconnect({ force: true })">
                    <IconRefresh class="size-5" />
                    <span>{{ $td('cloud.reconnect', 'Reconnect') }}</span>
                </Button>
            </template>
            <Markdown
                v-else-if="$cloud.offline"
                lang-key="cloud.setup.ongoing.offline"
                lang-default="You are offline, the backup will continue once you're back online."
            />
            <template v-else-if="error && !$cloud.setupRunning && !$cloud.syncing">
                <Markdown
                    lang-key="cloud.setup.ongoing.failed"
                    lang-default="Something went wrong backing up your data."
                />
                <div class="flex flex-wrap justify-center gap-2">
                    <Button variant="secondary" @click="$errors.inspect(error)">
                        {{ $td('errors.viewDetails', 'View details') }}
                    </Button>
                    <Button @click="$cloud.setup()">
                        <IconRefresh class="size-5" />
                        <span>{{ $td('cloud.setup.ongoing.retry', 'Try again') }}</span>
                    </Button>
                </div>
            </template>
            <template v-else>
                <Markdown
                    lang-key="cloud.setup.ongoing.info"
                    lang-default="This may take a while, the application will be available once it's done."
                />
                <ProgressBar v-if="$cloud.syncJob" :job="$cloud.syncJob" filled-class="bg-green-500" class="max-w-xs" />
                <IconRefresh v-else class="size-6 animate-spin text-green-500" />
            </template>
        </div>
    </div>
    <slot v-else />
</template>

<script setup lang="ts">
import { Button, Markdown, ProgressBar } from '@aerogel/core';
import Cloud from '@aerogel/plugin-local-first/services/Cloud';
import { computed } from 'vue';
import IconCloudUpload from '~icons/ic/sharp-cloud-upload';
import IconRefresh from '~icons/zondicons/refresh';

import CloudSetupConfig from './CloudSetupConfig.vue';

defineSlots<{
    default?(): unknown;
    icon?(props: { ongoing: boolean }): unknown;
}>();

const error = computed(() => Cloud.setupError ?? Cloud.syncError);
</script>
