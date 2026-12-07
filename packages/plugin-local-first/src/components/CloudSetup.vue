<template>
    <div v-if="$cloud.setupOngoing || $cloud.setupPending" class="grid grow place-items-center p-8">
        <div class="flex w-full max-w-md flex-col items-center gap-4 text-center">
            <slot name="icon" :ongoing="$cloud.setupOngoing">
                <IconCloudUpload class="text-primary-600 size-16" />
            </slot>
            <h1 class="text-2xl font-semibold">
                {{
                    $cloud.setupOngoing
                        ? $td('cloud.setup.ongoing.title', 'Synchronizing your data')
                        : $td('cloud.setup.title', 'Back up your data')
                }}
            </h1>

            <CloudSetupConfig v-if="status === 'config'" />
            <Markdown
                v-else-if="status === 'reconnecting'"
                lang-key="cloud.info.reconnecting"
                lang-default="Reconnecting..."
            />
            <template v-else-if="status === 'disconnected'">
                <Markdown
                    lang-key="cloud.setup.ongoing.disconnected"
                    lang-default="The synchronization of your data was interrupted, reconnect to your account in order to finish it."
                />
                <Button @click="$solid.reconnect({ force: true })">
                    <IconRefresh class="size-5" />
                    <span>{{ $td('cloud.reconnect', 'Reconnect') }}</span>
                </Button>
            </template>
            <template v-else-if="status === 'stopped'">
                <Markdown
                    lang-key="cloud.setup.ongoing.stopped"
                    lang-default="The synchronization has been stopped, resume it to finish setting up your data."
                />
                <Button @click="$cloud.setup()">
                    <IconPlay class="size-5" />
                    <span>{{ $td('cloud.setup.ongoing.resume', 'Resume') }}</span>
                </Button>
            </template>
            <Markdown
                v-else-if="status === 'offline'"
                lang-key="cloud.setup.ongoing.offline"
                lang-default="You are offline, the synchronization will continue once you're back online."
            />
            <template v-else-if="status === 'failed'">
                <Markdown
                    lang-key="cloud.setup.ongoing.failed"
                    lang-default="Something went wrong synchronizing your data."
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
                <Button variant="secondary" size="small" :disabled="$cloud.setupStopped" @click="$cloud.stopSetup()">
                    <IconStop class="size-4" />
                    <span>
                        {{
                            $cloud.setupStopped
                                ? $td('cloud.stopping', 'Stopping...')
                                : $td('cloud.setup.ongoing.stop', 'Stop')
                        }}
                    </span>
                </Button>
            </template>
            <Button
                v-if="stoppedStatuses.includes(status)"
                variant="ghost"
                size="small"
                class="mt-4"
                @click="$solid.logout()"
            >
                <IconLogout class="size-4" />
                <span>{{ $cloud.ready ? $td('cloud.logOut', 'Log out') : $td('cloud.disconnect', 'Disconnect') }}</span>
            </Button>
        </div>
    </div>
    <slot v-else />
</template>

<script setup lang="ts">
import { Button, Markdown, ProgressBar } from '@aerogel/core';
import Cloud from '@aerogel/plugin-local-first/services/Cloud';
import type { CloudSetupStatus } from '@aerogel/plugin-local-first/services/Cloud';
import { computed } from 'vue';
import IconCloudUpload from '~icons/ic/sharp-cloud-upload';
import IconLogout from '~icons/material-symbols/logout-rounded';
import IconPlay from '~icons/material-symbols/play-arrow-rounded';
import IconStop from '~icons/material-symbols/stop-rounded';
import IconRefresh from '~icons/zondicons/refresh';

import CloudSetupConfig from './CloudSetupConfig.vue';

const stoppedStatuses: CloudSetupStatus[] = ['disconnected', 'stopped', 'offline', 'failed'];

defineSlots<{
    default?(): unknown;
    icon?(props: { ongoing: boolean }): unknown;
}>();

const error = computed(() => Cloud.setupError ?? Cloud.syncError);
const status = computed(() => Cloud.setupStatus);
</script>
