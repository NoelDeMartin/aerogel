<template>
    <Modal title-hidden close-hidden :title="$td('account.title', 'Account')">
        <ProfileCard link-web-id>
            <template #action>
                <Button
                    variant="ghost"
                    class="py-2 hover:bg-gray-200 dark:hover:bg-white/10"
                    :title="$td('user.settings', 'Settings')"
                    @click="$ui.modal(SettingsModal)"
                >
                    <IconCog class="size-5" />
                    <span class="sr-only">{{ $td('user.settings', 'Settings') }}</span>
                </Button>
            </template>
        </ProfileCard>

        <div class="px-2">
            <div v-if="$localFirst.syncing" class="mt-4 flex items-center gap-2">
                <IconRefresh class="mt-0.5 size-6 shrink-0 animate-spin self-start text-green-500" />
                <div class="flex w-full flex-col">
                    <div class="flex flex-wrap items-baseline justify-between gap-x-2">
                        <Markdown lang-key="localFirst.info.syncing" lang-default="Synchronizing..." />
                        <JobCount :job="$localFirst.syncJob" />
                    </div>
                    <ProgressBar v-if="$localFirst.syncJob" :job="$localFirst.syncJob" filled-class="bg-green-500" />
                    <JobStalledNotice :job="$localFirst.syncJob" class="mt-2" />
                </div>
            </div>
            <div v-else-if="$solid.loginOngoing" class="mt-4 flex items-center gap-2">
                <IconRefresh class="mt-0.5 size-6 shrink-0 animate-spin self-start text-yellow-500" />
                <Markdown lang-key="localFirst.info.reconnecting" lang-default="Reconnecting..." />
            </div>
            <div v-else-if="disconnectedNotice" class="mt-4 flex items-center gap-2">
                <IconWarning
                    class="mt-0.5 size-6 shrink-0 self-start"
                    :class="disconnectedNotice.severity === 'error' ? 'text-red-500' : 'text-yellow-500'"
                />
                <div>
                    <Markdown :text="disconnectedNotice.message" />
                    <Link
                        v-if="showSolidErrorDetails"
                        class="text-sm text-red-700 opacity-50 hover:opacity-75 focus-visible:opacity-75 dark:text-red-400"
                        @click="$errors.inspect(Solid.error)"
                    >
                        {{ $td('errors.viewDetails', 'View details') }}
                    </Link>
                </div>
            </div>
            <div v-else-if="error" class="mt-4 flex items-center gap-2">
                <IconWarning class="mt-0.5 size-6 shrink-0 self-start text-red-500" />
                <div>
                    <Markdown :text="errorDescription" />
                    <Link
                        v-if="showErrorDetails"
                        class="text-sm text-red-700 opacity-50 hover:opacity-75 focus-visible:opacity-75 dark:text-red-400"
                        @click="$errors.inspect(error)"
                    >
                        {{ $td('errors.viewDetails', 'View details') }}
                    </Link>
                </div>
            </div>
            <div v-else-if="canResumeSync" class="mt-4 flex items-center gap-2">
                <IconPause class="mt-0.5 size-6 shrink-0 self-start text-gray-500 dark:text-gray-400" />
                <Markdown lang-key="localFirst.info.paused" lang-default="Synchronization paused" />
            </div>
            <div v-else-if="!$localFirst.ready" class="mt-4 flex items-center gap-2">
                <IconWarning class="mt-0.5 size-6 shrink-0 self-start text-yellow-500" />
                <Markdown lang-key="localFirst.info.setup" lang-default="Your data is not backed up yet." />
            </div>
            <div v-else-if="$localFirst.dirty" class="mt-4 flex items-center gap-2">
                <IconWarning class="mt-0.5 size-6 shrink-0 self-start text-yellow-500" />
                <Markdown
                    lang-key="localFirst.info.changes"
                    lang-default="Everything is up to date. | There is one local change. | There are {n} local changes."
                    :lang-params="$localFirst.localChangesCount"
                />
            </div>
            <div v-else-if="$localFirst.online || $localFirst.offline" class="mt-4 flex items-center gap-2">
                <IconCheckmarkOutline
                    class="mt-0.5 size-6 shrink-0 self-start"
                    :class="{
                        'text-green-500': $localFirst.online,
                        'text-gray-700 dark:text-gray-300': $localFirst.offline,
                    }"
                />
                <Markdown
                    v-if="$localFirst.online"
                    lang-key="localFirst.info.changes"
                    lang-default="Everything is up to date."
                    :lang-params="0"
                />
                <Markdown
                    v-else
                    lang-key="localFirst.info.offline"
                    lang-default="Everything is up to date, but you're currently offline."
                />
            </div>
            <div v-else class="mt-4 flex items-center gap-2">
                <IconWarning class="mt-0.5 size-6 shrink-0 self-start text-yellow-500" />
                <Markdown
                    lang-key="localFirst.info.disconnected"
                    lang-default="You are disconnected from your Solid account, all the changes you make will remain in your device."
                />
            </div>
            <AccountModalCustomSync v-for="(status, index) of customSyncStatuses" :key="index" :status />
            <AdvancedOptions class="mt-2">
                <ul class="flex flex-col gap-2">
                    <li>
                        <Checkbox
                            v-model="$solid.autoReconnect"
                            label-class="text-base"
                            :label="$td('localFirst.advanced.reconnect', 'Reconnect on startup')"
                        />
                    </li>
                    <li>
                        <Checkbox
                            v-model="$localFirst.startupSync"
                            label-class="text-base"
                            :label="$td('localFirst.advanced.startupSync', 'Synchronize on startup')"
                        />
                    </li>
                    <li v-for="(option, index) of customSyncOptions" :key="index">
                        <Checkbox
                            v-model="option.enabled.value"
                            label-class="text-base"
                            :label="translate(option.langKey)"
                        />
                    </li>
                    <li>
                        <Checkbox v-model="$localFirst.pollingEnabled" label-class="text-base">
                            <div class="flex items-center">
                                <span aria-hidden="true">{{ pollingText[0] }}</span>
                                <EditableContent
                                    type="number"
                                    :text="`${$localFirst.pollingMinutes}`"
                                    :aria-label="
                                        $td(
                                            'localFirst.advanced.pollingMinutes',
                                            'Synchronization interval (in minutes)',
                                        )
                                    "
                                    class="focus-within:border-focus mx-1 -mb-px border-b"
                                    @update="$localFirst.pollingMinutes = $event as number"
                                >
                                    {{ $localFirst.pollingMinutes }}
                                </EditableContent>
                                <span v-if="pollingText.length > 1" aria-hidden="true">{{ pollingText[1] }}</span>
                            </div>
                        </Checkbox>
                    </li>
                </ul>
            </AdvancedOptions>
        </div>

        <div v-if="!$solid.loginOngoing" class="mt-4 flex flex-row-reverse flex-wrap justify-start gap-2">
            <Button v-if="running || pausing" variant="secondary" :disabled="pausing" @click="pause()">
                <template v-if="$solid.isLoggedIn()">
                    <IconPause class="size-5" />
                    <span>{{
                        pausing
                            ? $td('localFirst.pausing', 'Pausing...')
                            : $td('localFirst.pause', 'Pause synchronization')
                    }}</span>
                </template>
                <template v-else>
                    <IconStop class="size-5" />
                    <span>{{
                        pausing
                            ? $td('localFirst.stopping', 'Stopping...')
                            : $td('localFirst.stop', 'Stop synchronization')
                    }}</span>
                </template>
            </Button>
            <Button v-else-if="!$solid.isLoggedIn()" :disabled="reconnecting" @click="reconnect()">
                <IconRefresh class="size-5" />
                <span>{{ $td('localFirst.reconnect', 'Reconnect') }}</span>
            </Button>
            <Button
                v-else-if="canResumeSync || customSyncStatuses.length > 0"
                :disabled="$localFirst.offline"
                @click="resume()"
            >
                <IconRefresh class="size-5" />
                <span>{{ $td('localFirst.resume', 'Resume synchronization') }}</span>
            </Button>
            <Button
                v-else-if="$localFirst.ready"
                :disabled="$localFirst.offline"
                @click="$localFirst.sync({ refreshUserProfile: true })"
            >
                <IconRefresh class="size-5" />
                <span>{{ $td('localFirst.sync', 'Synchronize') }}</span>
            </Button>
            <Button v-if="canSetup" @click="(($localFirst.setupDismissed = false), close())">
                <IconCloudUpload class="size-5" />
                <span>{{ $td('localFirst.setup.submit', 'Back up now') }}</span>
            </Button>
            <Button v-if="!running && !pausing" variant="secondary" @click="$solid.logout()">
                <IconLogout class="size-5" />
                <span>
                    {{
                        $localFirst.ready
                            ? $td('localFirst.logOut', 'Log out')
                            : $td('localFirst.disconnect', 'Disconnect')
                    }}
                </span>
            </Button>
        </div>
    </Modal>
</template>

<script setup lang="ts">
import {
    AdvancedOptions,
    Button,
    Checkbox,
    EditableContent,
    JobCount,
    JobStalledNotice,
    Link,
    Markdown,
    Modal,
    ProgressBar,
    SettingsModal,
    translate,
    translateWithDefault,
    useEvent,
    useModal,
} from '@aerogel/core';
import { useCustomSyncs } from '@aerogel/plugin-local-first/composables/useCustomSyncs';
import LocalFirst from '@aerogel/plugin-local-first/services/LocalFirst';
import { ProfileCard, Solid, getAuthenticator } from '@aerogel/plugin-solid';
import { arrayFilter } from '@noeldemartin/utils';
import { computed, ref } from 'vue';
import IconPause from '~icons/ic/baseline-pause';
import IconStop from '~icons/ic/baseline-stop';
import IconCloudUpload from '~icons/ic/sharp-cloud-upload';
import IconWarning from '~icons/ion/warning';
import IconLogout from '~icons/material-symbols/logout-rounded';
import IconCheckmarkOutline from '~icons/zondicons/checkmark-outline';
import IconCog from '~icons/zondicons/cog';
import IconRefresh from '~icons/zondicons/refresh';

import AccountModalCustomSync from './AccountModalCustomSync.vue';

const { close } = useModal();
const customSyncs = useCustomSyncs();
const customSyncStatuses = customSyncs.statuses;
const customSyncOptions = arrayFilter(LocalFirst.customSyncs.map(({ advancedOption }) => advancedOption));
const running = computed(() => LocalFirst.syncing || customSyncs.running.value);
const pausing = ref(false);
const reconnecting = ref(false);
const canResumeSync = computed(() => LocalFirst.syncPaused && Solid.isLoggedIn());
const canSetup = computed(
    () => Solid.isLoggedIn() && !LocalFirst.ready && !canResumeSync.value && !running.value && !pausing.value,
);
const pollingText = translateWithDefault('localFirst.advanced.polling', 'Synchronize every {minutes} minutes', {
    minutes: '%%separator%%',
}).split('%%separator%%');
const error = computed(() => Solid.error ?? LocalFirst.syncError);
const supportsPromptLogin = computed(() => {
    const name = Solid.previousSession?.authenticator ?? 'default';

    return getAuthenticator(name)?.capabilities.promptLogin ?? false;
});
const disconnectedNotice = computed((): { message: string; severity: 'warning' | 'error' } | null => {
    if (Solid.status !== 'disconnected') {
        return null;
    }

    switch (Solid.disconnectedReason) {
        case 'account-mismatch':
            return {
                severity: 'error',
                message: supportsPromptLogin.value
                    ? translateWithDefault(
                          'localFirst.info.accountMismatch',
                          'Another account signed in at your identity provider. Reconnect to sign in with your account.',
                      )
                    : translateWithDefault(
                          'localFirst.info.accountMismatchManualLogout',
                          'Another account signed in at your identity provider. Log out at your identity provider first, then reconnect.',
                      ),
            };

        case 'session-expired':
            return {
                severity: 'error',
                message: translateWithDefault(
                    'localFirst.info.sessionExpired',
                    'Your session has expired. Reconnect to continue synchronizing your data.',
                ),
            };

        case 'started-offline':
            return {
                severity: 'warning',
                message: translateWithDefault(
                    'localFirst.info.startedOffline',
                    "You started offline. Reconnect once you're back online.",
                ),
            };

        case 'pod-unreachable':
            return {
                severity: 'error',
                message:
                    typeof Solid.error === 'string'
                        ? Solid.error
                        : translateWithDefault(
                              'localFirst.info.podUnreachable',
                              "Your Solid POD couldn't be reached right now.",
                          ),
            };

        case 'provider-unreachable':
            return {
                severity: 'error',
                message:
                    typeof Solid.error === 'string'
                        ? Solid.error
                        : translateWithDefault(
                              'localFirst.info.providerUnreachable',
                              "Your identity provider couldn't be reached right now.",
                          ),
            };

        default:
            return null;
    }
});
const errorDescription = computed(() => {
    if (!error.value) {
        return;
    }

    if (typeof error.value === 'string') {
        return error.value;
    }

    return translateWithDefault('localFirst.info.error', 'There has been an error connecting.');
});
const showSolidErrorDetails = computed(() => Boolean(Solid.error && typeof Solid.error !== 'string'));
const showErrorDetails = computed(() => error.value && typeof error.value !== 'string');

async function pause() {
    pausing.value = true;

    try {
        await Promise.all([Solid.isLoggedIn() ? customSyncs.pause() : customSyncs.stop(), LocalFirst.pauseSync()]);
    } finally {
        pausing.value = false;
    }
}

async function reconnect() {
    reconnecting.value = true;

    await customSyncs.pause();

    reconnecting.value = false;

    await Solid.reconnect({ force: true });
}

function resume() {
    void customSyncs.resume();
    void LocalFirst.sync({ refreshUserProfile: true });
}

useEvent('auth:logout', close);
</script>
