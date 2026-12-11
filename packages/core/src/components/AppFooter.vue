<template>
    <footer v-if="$app.versionUrl" class="flex items-center justify-center gap-2 p-2.5">
        <Link size="small" :href="$app.sourceUrl">
            {{ $td('footer.source', 'Source') }}
        </Link>
        <span class="bg-links h-3 w-px" />
        <Link size="small" :href="$app.versionUrl">
            {{ $app.versionName }}
        </Link>
    </footer>
</template>

<script setup lang="ts">
import Link from '@aerogel/core/components/ui/Link.vue';
</script>
