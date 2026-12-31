<template>
    <footer class="flex items-center justify-center gap-3 p-4">
        <Link size="small" class="text-muted-text" href="https://aerogel.js.org">
            {{ $t('footer.about') }}
        </Link>
        <span class="bg-divider h-3 w-px" />
        <Link size="small" class="text-muted-text" href="https://github.com/NoelDeMartin/aerogel/tree/main/playground">
            {{ $t('footer.source') }}
        </Link>
        <template v-if="$app.versionUrl">
            <span class="bg-divider h-3 w-px" />
            <Link size="small" class="text-muted-text" :href="$app.versionUrl">
                {{ $app.versionName }}
            </Link>
        </template>
    </footer>
</template>
