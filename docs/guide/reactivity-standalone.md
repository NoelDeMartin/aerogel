# Standalone Reactivity

If you are building a Vue application but don't want to use the complete Aerogel stack, you can use `@aerogel/reactivity` to get the core reactive primitives that work with [Soukai](https://soukai.js.org/next/).

## Installation

Install the package alongside Soukai and Vue:

```sh
npm install @aerogel/reactivity soukai-bis vue
```

Make sure to [configure Soukai as usual](https://soukai.js.org/next/guide/getting-started/configuration.html), and then you can start using the composables right away.

## useModels()

You can use the `useModels()` composable to read all the models of a class:

```vue
<script setup lang="ts">
import { useModels } from '@aerogel/reactivity';

import Task from '@/models/Task';

const { models: tasks, loading } = useModels(Task);
</script>

<template>
    <p v-if="loading">Loading...</p>
    <ul v-else>
        <li v-for="task of tasks" :key="task.url">{{ task.name }}</li>
    </ul>
</template>
```

Models are read from the [default container](https://soukai.js.org/next/guide/core-concepts/models.html#default-container) of the class the first time they are used. After that, they are kept in memory and reused with every component using the same class. Whenever a model is created, updated, or deleted, the collection will be updated and trigger reactive changes.

Besides `models` and `loading`, it also returns the following:

- `refreshing`: Whether models are being read. The difference is that `loading` will only be `true` until models have been read (although `models` may already contain some of them), whereas `refreshing` will also be `true` when models are being updated (for example, when the [synchronized containers](#local-first) change).
- `status`: Either `pending`, `success`, or `error`.
- `loaded`: Whether `status` is `success`. Use this to tell apart an empty collection from one that couldn't be read, given that `loading` is `false` in both situations.
- `stale`: Whether `models` were restored from the [cache](#caching), because they are still being read.
- `error`: The error from the last read, or `null`.
- `state`: An object with the `status` and its data, to [narrow types](#narrowing-types).
- `refresh()`: Reads the models again, or waits for the current read if there is one. It never throws, failures are exposed in `error` instead.

These are the values you can expect in each situation:

| Situation                        | `status`  | `loading` | `refreshing` | `loaded` | `error`            |
| -------------------------------- | --------- | --------- | ------------ | -------- | ------------------ |
| Reading for the first time       | `pending` | `true`    | `true`       | `false`  | `null`             |
| Read succeeded                   | `success` | `false`   | `false`      | `true`   | `null`             |
| Read or refresh failed           | `error`   | `false`   | `false`      | `false`  | The error          |
| Refreshing                       | `success` | `false`   | `true`       | `true`   | `null`             |
| Retrying after a failure         | `error`   | `true`    | `true`       | `false`  | The previous error |
| Cleared (`clearTrackedModels()`) | `pending` | `false`   | `false`      | `false`  | `null`             |

When a refresh fails, the previous models are removed and `models` will be empty until a read succeeds. If only some documents in a collection can't be read, they are left out of `models` and passed to [`reportError`](#configuration), without setting `error`.

### Narrowing types

`models` is always an array, so most templates won't need anything else. If you'd rather have TypeScript make sure that every situation is handled, use `state` instead. It only includes `models` when they have been read, and `error` when reading failed:

```ts
const { state } = useModels(Task);
const summary = computed(() => {
    switch (state.value.status) {
        case 'pending':
            return 'Loading...';
        case 'success':
            return `${state.value.models.length} tasks`;
        case 'error':
            return `Something went wrong: ${state.value.error}`;
    }
});
```

With `useSingletonModel()`, the `success` state includes `model` instead of `models`.

### Reading specific models

You can use the `only` option to read some models without reading the entire collection:

```ts
const { models: tasks, error } = useModels(Task, { only: () => props.taskUrls });
```

Models can be in any container, and they are also updated after [synchronization](#local-first). In this case, `status`, `state`, `loaded`, and `error` refer to the given urls. If any of them can't be read, `models` will contain the rest and `error` will be set. When there is more than one failure, it will be an `AggregateError`.

### Filtering, sorting, and transforming models

Use the following options to get only the models you need:

```ts
const { models: pendingTasks } = useModels(Task, {
    where: (task) => !task.completed,
    orderBy: 'createdAt',
    direction: 'desc',
    limit: 10,
});
```

- `where`: Function to filter models.
- `orderBy`: Name of a field, or a function returning one or more values to sort by. Empty values are considered the lowest.
- `direction`: Either `asc` (default) or `desc`.
- `limit`: Maximum number of models, it can also be a ref or a getter.
- `map`: Function to transform each model. Results are reused until something they depend on changes.

When a model changes, these functions are called again only for that model. They can also use refs, but changing a ref used in every model evaluates all of them again. The entire collection is still read and kept in memory, even using `limit`.

### Loading relations

Use `load` to declare the relations and [computed attributes](https://soukai.js.org/next/guide/advanced/caching.html) you need. Relations can be nested:

```ts
const { models: shows } = useModels(Show, {
    load: {
        seasons: { episodes: true },
        watchProgress: true,
    },
    where: (show) => show.seasons.length > 1,
});
```

Declared relations are also reflected in the types, so `show.seasons` can't be `undefined` in this example. Models are updated when any of their declared relations change, even if related models are saved on their own. This doesn't recalculate computed attributes, which depend on their [invalidation strategy](https://soukai.js.org/next/guide/advanced/caching.html).

Models are left out until everything they declare has been loaded. If something can't be loaded, the model is left out and the failure is exposed in `error`. Call `refresh()` to try again, the promise it returns also waits for relations.

### Caching

Use `cacheKey` to store the results, so that they are available right away the next time the application is opened. This requires [configuring a cache](#configuration). Until models are read, `stale` will be `true` and `models` will contain the cached results.

### Other helpers

The model collections can also be accessed by the following helpers:

- `trackModels(Task)`: Starts tracking a collection, without reading it.
- `loadTrackedModels(Task)`: Reads the models of a collection, if they haven't been read already.
- `getTrackedModels(Task)`: Returns the models in a collection.
- `findTrackedModel(Task, url)`: Returns a model from a collection, or reads it if it hasn't been read yet.
- `refreshTrackedModels(Task)`: Updates the models of a collection (reads from the engine again), unless they were never requested.

## useModel()

If you already have a model, for example in a component prop, you can use `useModel()` to make it reactive and load its relations:

```ts
const props = defineProps<{ show: Show }>();
const { model: show, loading } = useModel(() => props.show, {
    load: { seasons: { episodes: true } },
});
```

`load` also supports computed attributes, which are calculated if they don't have a value. `model` will be `null` until everything is loaded, but it's available right away when there is nothing to load. It also returns `status`, `loading`, `loaded`, `error`, and `retry()`.

## Computed values

Models returned from `useModels()` and `useModel()` are reactive, and so are their related models. You can use them in Vue's `computed` as usual:

```ts
const { models: tasks } = useModels(Task);
const completedCount = computed(() => tasks.value.filter((task) => task.completed).length);
```

This runs the entire function every time one of the models changes. For large collections, use the [`useModels()` options](#filtering-sorting-and-transforming-models) instead.

Other model instances aren't reactive out of the box. Use [`useModel()`](#usemodel) in components, or `reactiveModel(model)` to get a reactive version of a model anywhere else.

## Local-first

If you're building a [local-first](https://soukai.js.org/next/guide/advanced/local-first.html) application, declare `static sync` on your models (optionally including `depth` for nested containers), boot your models, and boot the Sync service using `bootSync` instead of `Sync.boot`:

```ts
import { bootSync } from '@aerogel/reactivity';
import { IndexedDBEngine, LocalStorageSyncStorageProvider, bootModels, setEngine } from 'soukai-bis';

setEngine(new IndexedDBEngine());
bootModels({ Task });

await bootSync({
    storageProvider: new LocalStorageSyncStorageProvider(),
});
```

This way, registered models are tracked automatically with their declared `depth`, collections will be read from the containers used by the Sync service, and refreshed whenever synchronization updates or deletes documents. Collections used before calling `bootSync` will be emptied and read again, and stay in the loading state until they are. So it's safe to call `useModels()` before the Sync service is ready (for example, in a global store). Other than that, you can continue using the `Sync` service to connect, setup, synchronize, and disconnect as usual.

In order to display the synchronization status, you can use `useSyncSession` and `useLocalChanges`:

```vue
<script setup lang="ts">
import { useLocalChanges, useSyncSession } from '@aerogel/reactivity';

const session = useSyncSession();
const { count: localChangesCount } = useLocalChanges();
</script>

<template>
    <p v-if="session.status === 'disconnected'">Not connected</p>
    <p v-else-if="session.status === 'offline'">Offline</p>
    <p v-else-if="session.status === 'syncing'">Syncing...</p>
    <p v-else-if="session.error">Sync failed</p>
    <p v-else-if="localChangesCount > 0">{{ localChangesCount }} pending changes</p>
    <p v-else>Up to date</p>
</template>
```

`useSyncSession` returns a reactive copy of the [sync state](https://soukai.js.org/next/guide/advanced/local-first.html#state-updates), and `useLocalChanges` returns the number of local changes that haven't been pushed (`count`), and whether there are any (`dirty`).

## Configuration

You can read or update the reactivity configuration with `getReactivityConfig()` and `setReactivityConfig(options)` (which accepts partial options):

```ts
import { setReactivityConfig } from '@aerogel/reactivity';

setReactivityConfig({
    reportError: (error) => myErrorReporter.report(error),
    syncRefreshInterval: 200,
});
```

Available options:

- `reportError`: By default, errors that happen in the background (such as reading collections) are logged in the console. You can use this option to report them somewhere else.
- `modelsCache`: Configures the cache used by the `cacheKey` option of `useModels`. It's an object implementing the `ReactivityCache` interface, with async `get(key)` and `set(key, value)` methods, and `onDeleted(listener)` and `onCleared(listener)` to find out when cached values are removed. You could implement it using IndexedDB or `localStorage`.
- `createModelsWorker`: When using the `IndexedDBEngine`, large collections (more than 100 documents) can be read in a [Web Worker](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API) to avoid blocking the UI. This option receives a factory that returns an object implementing the `ModelsWorker` interface.
- `indexedDBSnapshotsEnabled`: When using the `IndexedDBEngine`, collections store a snapshot of their models next to each document, so that they can be loaded much faster next time without reading the documents (in exchange for using more storage). This is enabled by default, and disabling it removes existing snapshots.
- `syncRefreshInterval`: Tracked collections are refreshed while a synchronization is running, as soon as it updates their documents. To avoid refreshing them once per document, updates are batched and applied every 100 milliseconds by default. Use this option to change that interval, in milliseconds. Any remaining updates are applied when the synchronization finishes.
