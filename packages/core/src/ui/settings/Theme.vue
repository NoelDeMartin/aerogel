<template>
    <Select
        v-model="$ui.colorScheme"
        class="flex flex-col items-start md:flex-row"
        as="div"
        :options
        :render-option="renderColorScheme"
    >
        <div class="grow">
            <SelectLabel class="text-base font-semibold">
                {{ $td('settings.theme', 'Theme') }}
            </SelectLabel>
            <Markdown
                lang-key="settings.themeDescription"
                lang-default="Choose between light and dark mode."
                class="mt-1 text-sm text-gray-500 dark:text-gray-400"
            />
        </div>
        <Button variant="ghost" :as="SelectTrigger" class="grid w-auto outline-none" />
        <SelectOptions />
    </Select>
</template>

<script setup lang="ts">
import Button from '@aerogel/core/components/ui/Button.vue';
import Markdown from '@aerogel/core/components/ui/Markdown.vue';
import Select from '@aerogel/core/components/ui/Select.vue';
import SelectLabel from '@aerogel/core/components/ui/SelectLabel.vue';
import SelectOptions from '@aerogel/core/components/ui/SelectOptions.vue';
import SelectTrigger from '@aerogel/core/components/ui/SelectTrigger.vue';
import { translateWithDefault } from '@aerogel/core/lang/utils';
import UI from '@aerogel/core/ui/UI';
import { ColorSchemes } from '@aerogel/core/ui/utils';
import type { ColorScheme } from '@aerogel/core/ui/utils';

const options = Object.values(ColorSchemes);

function renderColorScheme(colorScheme: ColorScheme): string {
    switch (colorScheme) {
        case ColorSchemes.System:
            return translateWithDefault('settings.themeSystem', 'System ({theme})', {
                theme: renderColorScheme(UI.systemColorScheme),
            });
        case ColorSchemes.Light:
            return translateWithDefault('settings.themeLight', 'Light');
        case ColorSchemes.Dark:
            return translateWithDefault('settings.themeDark', 'Dark');
    }
}
</script>
