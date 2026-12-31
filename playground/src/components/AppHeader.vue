<template>
    <header class="border-divider bg-surface border-b px-4 py-3">
        <div class="mx-auto flex min-h-10 max-w-(--breakpoint-lg) items-center justify-between gap-4">
            <h1 class="text-lg font-semibold">
                <RouterLink :to="{ name: 'home' }" class="flex items-center gap-2">
                    <i-noto-test-tube class="size-6" /> {{ $t('app.title') }}
                </RouterLink>
            </h1>
            <ErrorLogs />
        </div>
    </header>
</template>
