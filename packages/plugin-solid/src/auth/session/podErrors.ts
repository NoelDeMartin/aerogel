import { NetworkRequestFailed, Unauthorized, UnsuccessfulNetworkRequest } from '@noeldemartin/solid-utils';

const REFUSED_STATUSES = new Set([400, 401, 403]);

export function isRefusedByPod(error: unknown): boolean {
    if (error instanceof Unauthorized) {
        return true;
    }

    if (!(error instanceof NetworkRequestFailed) || !(error.cause instanceof UnsuccessfulNetworkRequest)) {
        return false;
    }

    return REFUSED_STATUSES.has(error.cause.response.status);
}
