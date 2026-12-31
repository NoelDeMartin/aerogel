<template>
    <IconSpinner v-bind="$attrs" class="motion-reduce:hidden" />
    <IconLoading v-bind="$attrs" class="motion-safe:hidden" />
</template>

<script setup lang="ts">
import IconLoading from '~icons/mdi/loading';
import IconSpinner from '~icons/svg-spinners/90-ring-with-bg';

defineOptions({ inheritAttrs: false });
</script>
