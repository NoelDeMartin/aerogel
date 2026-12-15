<template>
    <Markdown
        lang-key="localFirst.setup.prompt"
        lang-default="There is data in this device that isn't backed up yet, do you want to back it up now?"
    />
    <AdvancedOptions class="w-full text-left">
        <p class="text-sm text-gray-600 dark:text-gray-400">
            {{ $td('localFirst.setup.containersInfo', 'Choose where to store your data:') }}
        </p>
        <p v-if="!containerUrls" class="mt-2 text-sm">{{ $td('localFirst.setup.loading', 'Loading...') }}</p>
        <ul v-else class="mt-2 flex flex-col gap-2">
            <li v-for="(_, modelName) of containerUrls" :key="modelName">
                <Input
                    :label="containerLabel(modelName)"
                    :model-value="containerUrls[modelName]"
                    @update:model-value="containerUrls[modelName] = String($event)"
                />
            </li>
        </ul>
    </AdvancedOptions>
    <div class="flex flex-wrap justify-center gap-2">
        <Button variant="secondary" @click="$localFirst.dismissSetup()">
            {{ $td('localFirst.setup.dismiss', 'Do it later') }}
        </Button>
        <Button @click="$localFirst.setup(containerUrls ? { containerUrls } : undefined)">
            <IconCloudUpload class="size-5" />
            <span>{{ $td('localFirst.setup.submit', 'Back up now') }}</span>
        </Button>
    </div>
</template>

<script setup lang="ts">
import { AdvancedOptions, Button, Errors, Input, Markdown, translateWithDefault } from '@aerogel/core';
import LocalFirst from '@aerogel/plugin-local-first/services/LocalFirst';
import type { SetupContainerUrls } from '@aerogel/plugin-local-first/services/LocalFirst';
import { onMounted, ref } from 'vue';
import IconCloudUpload from '~icons/ic/sharp-cloud-upload';

const containerUrls = ref<SetupContainerUrls | null>(null);

function containerLabel(modelName: string): string {
    return translateWithDefault(`localFirst.setup.containers.${modelName}`, modelName);
}

onMounted(async () => {
    try {
        containerUrls.value = await LocalFirst.getDefaultSetupContainerUrls();
    } catch (error) {
        containerUrls.value = {};

        await Errors.report(error);
    }
});
</script>
