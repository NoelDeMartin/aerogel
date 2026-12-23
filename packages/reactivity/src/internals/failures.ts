import { arrayEquals, arrayUnique, isInstanceOf, isTruthy, urlRoute } from '@noeldemartin/utils';
import type { ModelConstructor } from 'soukai-bis';
import { shallowRef } from 'vue';

function applyFailureChanges(failures: Map<string, Error>, changes: DocumentFailureChanges): Map<string, Error> {
    const updatedFailures = new Map(failures);

    for (const [documentUrl, failure] of changes) {
        failure ? updatedFailures.set(documentUrl, failure) : updatedFailures.delete(documentUrl);
    }

    return updatedFailures;
}

export type DocumentFailureChanges = Iterable<readonly [string, Error | null]>;

export interface DocumentFailures {
    has(documentUrl: string): boolean;
    getUrlsError(urls: string[], previousError?: unknown): Error | null;
    update(changes: DocumentFailureChanges): void;
    reset(): void;
    addBeforeAndClearAfter(newFailures: Map<string, Error>, operation: () => void): void;
    merge(
        readFailures: Map<string, Error>,
        changes: DocumentFailureChanges,
        wasRead: (documentUrl: string) => boolean,
    ): Map<string, Error>;
}

export function createDocumentError(modelClass: ModelConstructor, error: unknown, documentUrl: string): Error {
    return new Error(`Failed loading ${modelClass.modelName} from ${documentUrl}`, { cause: error });
}

export function createDocumentsError(modelClass: ModelConstructor, errors: Error[]): Error {
    const [error, ...otherErrors] = errors;

    return error && otherErrors.length === 0
        ? error
        : new AggregateError(errors, `Failed loading ${modelClass.modelName} from ${errors.length} documents`);
}

export function trackDocumentFailures(modelClass: ModelConstructor): DocumentFailures {
    const failures = shallowRef(new Map<string, Error>());

    function update(changes: DocumentFailureChanges): void {
        const updatedFailures = applyFailureChanges(failures.value, changes);

        if (updatedFailures.size > 0 || failures.value.size > 0) {
            failures.value = updatedFailures;
        }
    }

    return {
        has: (documentUrl) => failures.value.has(documentUrl),
        getUrlsError(urls, previousError) {
            const documentUrls = arrayUnique(urls.map((url) => urlRoute(url)));
            const errors = documentUrls.map((documentUrl) => failures.value.get(documentUrl)).filter(isTruthy);

            if (errors.length === 0) {
                return null;
            }

            return isInstanceOf(previousError, AggregateError) && arrayEquals(previousError.errors, errors)
                ? previousError
                : createDocumentsError(modelClass, errors);
        },
        update,
        reset() {
            failures.value = new Map();
        },
        addBeforeAndClearAfter(newFailures, operation) {
            update(newFailures);
            operation();

            failures.value = newFailures;
        },
        merge(readFailures, changes, wasRead) {
            const unreadFailures = Array.from(failures.value).filter(([documentUrl]) => !wasRead(documentUrl));

            return applyFailureChanges(new Map([...unreadFailures, ...readFailures]), changes);
        },
    };
}
