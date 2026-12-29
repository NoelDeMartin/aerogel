<template>
    <div
        v-if="$localFirst.setupOngoing || $localFirst.setupPending"
        class="grid grow grid-cols-1 place-items-center p-8"
    >
        <div class="flex w-full max-w-md flex-col items-center gap-4 text-center">
            <slot name="icon" :ongoing="$localFirst.setupOngoing">
                <IconCloudUpload class="text-primary-600 size-16" />
            </slot>
            <h1 class="text-2xl font-semibold">
                {{
                    $localFirst.setupOngoing
                        ? $td('localFirst.setup.ongoing.title', 'Synchronizing your data')
                        : $td('localFirst.setup.title', 'Back up your data')
                }}
            </h1>

            <SyncSetupConfig v-if="status === 'pending'" />
            <Markdown
                v-else-if="status === 'reconnecting'"
                lang-key="localFirst.info.reconnecting"
                lang-default="Reconnecting..."
            />
            <template v-else-if="status === 'disconnected'">
                <Markdown
                    lang-key="localFirst.setup.ongoing.disconnected"
                    lang-default="The synchronization of your data was interrupted, reconnect to your account in order to finish it."
                />
                <Button @click="$solid.reconnect({ force: true })">
                    <IconRefresh class="size-5" />
                    <span>{{ $td('localFirst.reconnect', 'Reconnect') }}</span>
                </Button>
            </template>
            <template v-else-if="status === 'paused'">
                <Markdown
                    lang-key="localFirst.setup.ongoing.paused"
                    lang-default="The synchronization has been paused, resume it to finish setting up your data."
                />
                <Button @click="$localFirst.setup()">
                    <IconPlay class="size-5" />
                    <span>{{ $td('localFirst.setup.ongoing.resume', 'Resume') }}</span>
                </Button>
            </template>
            <Markdown
                v-else-if="status === 'offline'"
                lang-key="localFirst.setup.ongoing.offline"
                lang-default="You are offline, the synchronization will continue once you're back online."
            />
            <template v-else-if="status === 'failed'">
                <Markdown
                    lang-key="localFirst.setup.ongoing.failed"
                    lang-default="Something went wrong synchronizing your data."
                />
                <div class="flex flex-wrap justify-center gap-2">
                    <Button variant="secondary" @click="$errors.inspect(error)">
                        {{ $td('errors.viewDetails', 'View details') }}
                    </Button>
                    <Button @click="$localFirst.setup()">
                        <IconRefresh class="size-5" />
                        <span>{{ $td('localFirst.setup.ongoing.retry', 'Try again') }}</span>
                    </Button>
                </div>
            </template>
            <template v-else>
                <Markdown
                    lang-key="localFirst.setup.ongoing.info"
                    lang-default="This may take a while, the application will be available once it's done."
                />
                <div v-if="$localFirst.syncJob" class="flex w-full max-w-xs flex-col items-center gap-2">
                    <ProgressBar :job="$localFirst.syncJob" />
                    <JobCount :job="$localFirst.syncJob" />
                    <JobStalledNotice :job="$localFirst.syncJob" />
                </div>
                <IconRefresh v-else class="text-primary-500 size-6 animate-spin" />
                <Button
                    variant="secondary"
                    size="small"
                    :disabled="$localFirst.setupPaused"
                    @click="$localFirst.pauseSetup()"
                >
                    <IconPause class="size-4" />
                    <span>
                        {{
                            $localFirst.setupPaused
                                ? $td('localFirst.pausing', 'Pausing...')
                                : $td('localFirst.setup.ongoing.pause', 'Pause')
                        }}
                    </span>
                </Button>
            </template>
            <div
                v-if="$solid.user || showLogout"
                class="mt-2 flex w-full flex-wrap items-center justify-center gap-x-2 gap-y-1"
            >
                <SolidAccountIdentity />
                <Button v-if="showLogout" variant="ghost" size="small" @click="$solid.logout()">
                    <IconLogout class="size-4" />
                    <span>
                        {{
                            $localFirst.ready
                                ? $td('localFirst.logOut', 'Log out')
                                : $td('localFirst.disconnect', 'Disconnect')
                        }}
                    </span>
                </Button>
            </div>
        </div>
    </div>
    <slot v-else />
</template>

<script setup lang="ts">
import { Button, JobCount, JobStalledNotice, Markdown, ProgressBar } from '@aerogel/core';
import LocalFirst from '@aerogel/plugin-local-first/services/LocalFirst';
import type { LocalFirstSetupStatus } from '@aerogel/plugin-local-first/services/LocalFirst';
import { SolidAccountIdentity } from '@aerogel/plugin-solid';
import { computed } from 'vue';
import IconCloudUpload from '~icons/ic/sharp-cloud-upload';
import IconLogout from '~icons/material-symbols/logout-rounded';
import IconPause from '~icons/material-symbols/pause-rounded';
import IconPlay from '~icons/material-symbols/play-arrow-rounded';
import IconRefresh from '~icons/zondicons/refresh';

import SyncSetupConfig from './SyncSetupConfig.vue';

const pausedStatuses: LocalFirstSetupStatus[] = ['disconnected', 'paused', 'offline', 'failed'];

defineSlots<{
    default?(): unknown;
    icon?(props: { ongoing: boolean }): unknown;
}>();

const error = computed(() => LocalFirst.setupError);
const status = computed(() => LocalFirst.setupStatus);
const showLogout = computed(() => pausedStatuses.includes(status.value));
</script>
