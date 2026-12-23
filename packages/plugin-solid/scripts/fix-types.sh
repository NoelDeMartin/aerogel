#!/usr/bin/env bash

# Module augmentations are included in all entry points, but their types are only available in index.d.ts.
sed -i "/^declare module '@aerogel\/core'/,\$d" dist/workers-runtime.d.ts
