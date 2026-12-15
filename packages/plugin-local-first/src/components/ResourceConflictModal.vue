<template>
    <!-- @vue-generic {import('soukai-bis').ResourceConflictResolution} -->
    <Modal v-slot="{ close }" :title="title" persistent>
        <Markdown :text="message" />

        <div class="mt-4 flex flex-row-reverse gap-2">
            <Button :variant="prompt?.deleteVariant ?? 'danger'" @click="close('delete')">
                {{ prompt?.deleteText ?? $td('localFirst.deletionConflict.delete', 'Delete') }}
            </Button>
            <Button :variant="prompt?.restoreVariant ?? 'secondary'" @click="close('restore')">
                {{ prompt?.restoreText ?? $td('localFirst.deletionConflict.restore', 'Restore') }}
            </Button>
        </div>
    </Modal>
</template>

<script setup lang="ts">
import { Button, Markdown, Modal, translateWithDefault } from '@aerogel/core';
import type { ResourceConflictPrompt } from '@aerogel/plugin-local-first/services/LocalFirst';
import { stringSplitWords } from '@noeldemartin/utils';
import type { ResourceConflict, ResourceConflictResolution } from 'soukai-bis';
import { computed } from 'vue';

const { conflict, prompt } = defineProps<{
    conflict: ResourceConflict;
    prompt?: ResourceConflictPrompt;
}>();

defineEmits<{ close: [result: ResourceConflictResolution] }>();

const modelName = computed(() => {
    const name = conflict.model?.static().modelName;

    return name
        ? translateWithDefault(`models.${name}`, stringSplitWords(name).join(' ').toLowerCase())
        : translateWithDefault('localFirst.deletionConflict.resource', 'resource');
});
const item = computed(() => `${modelName.value} at \`${conflict.resourceUrl}\``);
const title = computed(() => {
    if (prompt?.title) {
        return prompt.title;
    }

    return conflict.type === 'resource-deleted-remotely'
        ? translateWithDefault('localFirst.deletionConflict.deletedRemotelyTitle', 'Deleted on another device')
        : translateWithDefault('localFirst.deletionConflict.deletedLocallyTitle', 'Changed on another device');
});
const message = computed(() => {
    if (prompt?.message) {
        return prompt.message;
    }

    return conflict.type === 'resource-deleted-remotely'
        ? translateWithDefault(
              'localFirst.deletionConflict.deletedRemotely',
              'The {item} was deleted on another device, but it has changes on this device that have not been ' +
                  'synchronized yet. Do you want to delete it, or restore it with your changes?',
              { item: item.value },
          )
        : translateWithDefault(
              'localFirst.deletionConflict.deletedLocally',
              'You deleted the {item} on this device, but it was changed on another device in the meantime. ' +
                  'Do you want to delete it, or restore it with those changes?',
              { item: item.value },
          );
});
</script>
