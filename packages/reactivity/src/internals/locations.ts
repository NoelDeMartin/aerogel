import { urlRoute } from '@noeldemartin/utils';
import { Sync } from 'soukai-bis';
import type { ModelConstructor, ModelWithUrl } from 'soukai-bis';

export function isDocumentInContainer(documentUrl: string, containerUrl: string, depth: number = 0): boolean {
    return (
        documentUrl.startsWith(containerUrl) && documentUrl.slice(containerUrl.length).split('/').length - 1 <= depth
    );
}

export function isTrackedUrl(url: string, documentUrl: string, trackedUrls: string[], depth: number = 0): boolean {
    return trackedUrls.some((trackedUrl) => {
        if (!trackedUrl.endsWith('/')) {
            return trackedUrl === url;
        }

        return isDocumentInContainer(documentUrl, trackedUrl, depth);
    });
}

export function getModelDocumentUrl(model: ModelWithUrl): string {
    return model.getSourceDocumentUrl() ?? urlRoute(model.url);
}

export function isTrackedDocument(
    documentUrl: string,
    trackedUrls: string[],
    options: { depth?: number; includeContainers?: boolean } = {},
): boolean {
    return trackedUrls.some((trackedUrl) => {
        if (!trackedUrl.endsWith('/')) {
            return urlRoute(trackedUrl) === documentUrl;
        }

        if (!options.includeContainers && documentUrl.endsWith('/')) {
            return false;
        }

        return isDocumentInContainer(documentUrl, trackedUrl, options.depth);
    });
}

export function isTrackedModel(model: ModelWithUrl, trackedUrls: string[], depth: number = 0): boolean {
    return isTrackedUrl(model.url, getModelDocumentUrl(model), trackedUrls, depth);
}

export function getTrackedUrls(modelClass: ModelConstructor): string[] {
    return Sync.getDiscoveryUrls(modelClass);
}
