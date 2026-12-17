<template>
    <Modal :title="$td('solid.profile.edit.title', 'Edit profile')" :persistent="saving">
        <Form :form @submit="submit()">
            <div class="flex items-center gap-4">
                <img
                    v-if="previewUrl"
                    :src="previewUrl"
                    alt=""
                    class="size-16 shrink-0 rounded-full object-cover sm:size-20"
                />
                <SolidAvatar v-else :user="previewUser" class="size-16 shrink-0 sm:size-20" />
                <div class="flex flex-col gap-2">
                    <span class="text-sm font-medium text-gray-700 dark:text-gray-300">
                        {{ $td('solid.profile.edit.avatar', 'Avatar') }}
                    </span>
                    <div class="flex flex-wrap gap-2">
                        <Button
                            type="button"
                            size="small"
                            variant="secondary"
                            :disabled="saving"
                            @click="$fileInput?.click()"
                        >
                            <IconUpload class="size-4 shrink-0" />
                            {{ $td('solid.profile.edit.changeAvatar', 'Change avatar') }}
                        </Button>
                        <Button
                            v-if="hasAvatar"
                            type="button"
                            size="small"
                            variant="ghost"
                            :disabled="saving"
                            @click="removeAvatar()"
                        >
                            <IconTrash class="size-4 shrink-0" />
                            {{ $td('solid.profile.edit.removeAvatar', 'Remove avatar') }}
                        </Button>
                    </div>
                </div>
                <input ref="$fileInputRef" type="file" accept="image/*" class="hidden" @change="onFileSelected" />
            </div>
            <Input
                name="name"
                class="mt-4"
                :label="$td('solid.profile.edit.name', 'Display name')"
                :placeholder="$td('solid.profile.edit.namePlaceholder', 'Your name')"
            />
            <div class="mt-4 flex justify-end gap-2">
                <Button variant="secondary" :disabled="saving" @click="close()">
                    {{ $td('ui.cancel', 'Cancel') }}
                </Button>
                <Button submit :loading="saving">
                    {{ $td('solid.profile.edit.save', 'Save') }}
                </Button>
            </div>
        </Form>
    </Modal>
</template>

<script setup lang="ts">
import { Button, Errors, Form, Input, Modal, useForm, useLoading, useModal } from '@aerogel/core';
import Solid from '@aerogel/plugin-solid/services/Solid';
import type { SolidUserProfile } from '@noeldemartin/solid-utils';
import { computed, onUnmounted, ref, useTemplateRef } from 'vue';
import { z } from 'zod';
import IconTrash from '~icons/ph/trash';
import IconUpload from '~icons/ph/upload-simple';

import SolidAvatar from './SolidAvatar.vue';

const { user } = defineProps<{ user: SolidUserProfile }>();
const { close } = useModal();
const $fileInput = useTemplateRef('$fileInputRef');
const { loading: saving, run: save } = useLoading({ min: 0 });
const avatar = ref<File | null | undefined>(undefined);
const previewUrl = ref<string | null>(null);
const form = useForm({
    name: z.string().default(user.name ?? ''),
});
const hasAvatar = computed(() => avatar.value instanceof File || (avatar.value !== null && !!user.avatarUrl));
const previewUser = computed<SolidUserProfile>(() =>
    avatar.value === null ? { ...user, avatarUrl: undefined } : user,
);

function revokePreview(): void {
    if (!previewUrl.value) {
        return;
    }

    URL.revokeObjectURL(previewUrl.value);
    previewUrl.value = null;
}

function onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
        return;
    }

    revokePreview();
    avatar.value = file;
    previewUrl.value = URL.createObjectURL(file);
    input.value = '';
}

function removeAvatar(): void {
    revokePreview();
    avatar.value = null;
}

async function submit(): Promise<void> {
    if (saving.value) {
        return;
    }

    try {
        await save(() => Solid.updateProfile({ name: form.name, avatar: avatar.value }));

        close();
    } catch (error) {
        await Errors.report(error);
    }
}

onUnmounted(revokePreview);
</script>
