<template>
    <div class="p-1">
        <div
            class="group-data-[highlighted]:bg-surface-muted group-data-[state=unchecked]:text-muted-text relative flex max-w-[calc(100vw-2rem)] cursor-pointer items-center gap-2 truncate rounded-md px-2 py-1 text-sm select-none *:truncate group-data-[disabled]:opacity-50 group-data-[state=checked]:font-semibold"
        >
            <slot />
        </div>
    </div>
</template>
