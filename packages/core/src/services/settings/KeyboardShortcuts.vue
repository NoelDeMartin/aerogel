<template>
    <Setting
        v-if="$keyboard.hasSingleKeyShortcuts() || initiallyDisabled"
        title-id="keyboard-shortcuts-setting"
        :title="$td('settings.keyboardShortcuts', 'Keyboard shortcuts')"
        :description="
            $td(
                'settings.keyboardShortcutsDescription',
                'Use single-key shortcuts. Turn them off if they get in the way of speech input or other assistive technologies.',
            )
        "
    >
        <Switch v-model="$keyboard.singleKeyShortcuts" aria-labelledby="keyboard-shortcuts-setting" />
    </Setting>
</template>

<script setup lang="ts">
import Setting from '@aerogel/core/components/ui/Setting.vue';
import Switch from '@aerogel/core/components/ui/Switch.vue';
import Keyboard from '@aerogel/core/services/Keyboard';

const initiallyDisabled = !Keyboard.singleKeyShortcuts;
</script>
