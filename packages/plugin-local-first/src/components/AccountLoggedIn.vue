<template>
    <div class="relative size-12">
        <button
            class="clickable focus-visible:outline-focus flex size-full rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            type="button"
            :title="$td('account.open', 'Open account')"
            @click="$ui.modal(AccountModal)"
        >
            <SolidAvatar class="size-full" />
            <div
                v-if="spinnerClasses"
                aria-hidden="true"
                class="absolute -inset-1 animate-spin rounded-full border-2 border-[currentColor_transparent]"
                :class="spinnerClasses"
            />
            <span class="sr-only">{{ $td('account.open', 'Open account') }}</span>
        </button>
        <div
            class="border-background pointer-events-none absolute right-0 bottom-0 size-3 rounded-full border-2"
            :class="accountStatus.classes"
        >
            <span class="sr-only">{{ accountStatus.message }}</span>
        </div>
        <span role="status" class="sr-only">{{ customSyncLabels }}</span>
    </div>
</template>

<script setup lang="ts">
import { translateWithDefault } from '@aerogel/core';
import { useCustomSyncs } from '@aerogel/plugin-local-first/composables/useCustomSyncs';
import LocalFirst from '@aerogel/plugin-local-first/services/LocalFirst';
import { Solid, SolidAvatar } from '@aerogel/plugin-solid';
import { SyncStatuses } from 'soukai-bis';
import { computed } from 'vue';

import AccountModal from './AccountModal.vue';

interface AccountStatus {
    classes: string;
    message: string;
    spinnerClasses?: string;
}

const { statuses: customSyncStatuses, running: customSyncsRunning } = useCustomSyncs();
const customSyncLabels = computed(() => customSyncStatuses.value.map(({ label }) => label).join(', '));
const accountStatus = computed((): AccountStatus => {
    if (LocalFirst.syncing) {
        return {
            spinnerClasses: 'text-success-500',
            classes: 'bg-success-500 sr-only',
            message: getAccountStatusMessage() ?? '',
        };
    }

    if (Solid.loginOngoing) {
        return {
            spinnerClasses: 'text-warning-500',
            classes: 'bg-warning-500 sr-only',
            message: translateWithDefault('localFirst.info.reconnecting', 'Reconnecting...'),
        };
    }

    if (Solid.disconnectedReason === 'account-mismatch') {
        return {
            classes: 'bg-danger-500',
            message: translateWithDefault(
                'account.accountMismatch',
                'Another account signed in at your identity provider.',
            ),
        };
    }

    if (Solid.disconnectedReason === 'session-expired') {
        return {
            classes: 'bg-danger-500',
            message: translateWithDefault('account.sessionExpired', 'Your session has expired.'),
        };
    }

    if (Solid.error || LocalFirst.syncError) {
        return {
            classes: 'bg-danger-500',
            message: translateWithDefault('account.error', 'There has been an error connecting with your account.'),
        };
    }

    if (!Solid.isLoggedIn() || LocalFirst.dirty || !LocalFirst.ready) {
        return {
            classes: 'bg-warning-500',
            message: translateWithDefault(
                'account.dirty',
                "There are local changes that haven't been synchronized yet.",
            ),
        };
    }

    return {
        classes: LocalFirst.status === SyncStatuses.Online ? 'bg-success-500' : 'bg-gray-500',
        message: getAccountStatusMessage() ?? '',
    };
});
const spinnerClasses = computed(
    () => accountStatus.value.spinnerClasses ?? (customSyncsRunning.value ? 'text-success-500' : null),
);

function getAccountStatusMessage(): string | undefined {
    switch (LocalFirst.status) {
        case SyncStatuses.Syncing:
            return translateWithDefault('localFirst.status.syncing', 'Synchronization in progress');
        case SyncStatuses.Online:
            return translateWithDefault('localFirst.status.online', 'Online');
        case SyncStatuses.Offline:
            return translateWithDefault('localFirst.status.offline', 'Offline');
        case SyncStatuses.Disconnected:
            return translateWithDefault('localFirst.status.disconnected', 'Disconnected');
    }
}
</script>
