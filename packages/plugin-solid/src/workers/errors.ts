import type { RpcErrorSerializer } from '@aerogel/core/workers-rpc';
import { restoreError, serializeError } from 'soukai-bis';

export const soukaiErrorSerializer: RpcErrorSerializer = {
    serialize: serializeError,
    restore: restoreError,
};
