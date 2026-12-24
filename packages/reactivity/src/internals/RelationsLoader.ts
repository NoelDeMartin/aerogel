import type DeclaredRelations from '@aerogel/reactivity/internals/DeclaredRelations';
import { reportErrorInBackground } from '@aerogel/reactivity/internals/errors';
import type { Model } from 'soukai-bis';

interface LoadableEntry {
    model: Model;
}

interface LoadFailure {
    model: Model;
    error: Error;
}

export default class RelationsLoader<TEntry extends LoadableEntry> {
    private relations: DeclaredRelations;
    private onLoaded: (entry: TEntry) => void;
    private loadingEntries = new Map<TEntry, Promise<void>>();
    private failures = new Map<TEntry, LoadFailure>();

    constructor(relations: DeclaredRelations, onLoaded: (entry: TEntry) => void) {
        this.relations = relations;
        this.onLoaded = onLoaded;
    }

    public getLoadingEntries(): TEntry[] {
        return Array.from(this.loadingEntries.keys());
    }

    public getErrors(): Error[] {
        return Array.from(this.failures.values(), ({ error }) => error);
    }

    public hasLoadingEntries(): boolean {
        return this.loadingEntries.size > 0;
    }

    public hasFailures(): boolean {
        return this.failures.size > 0;
    }

    public isLoading(entry: TEntry): boolean {
        return this.loadingEntries.has(entry);
    }

    public hasFailed(entry: TEntry): boolean {
        return this.failures.has(entry);
    }

    public loadOnce(entry: TEntry): void {
        if (this.failures.get(entry)?.model === entry.model) {
            return;
        }

        this.load(entry);
    }

    public retryFailures(): void {
        this.failures.forEach((_, entry) => this.load(entry));
    }

    public async waitLoadingEntries(): Promise<void> {
        await Promise.all(this.loadingEntries.values());
    }

    public clearFailure(entry: TEntry): void {
        this.failures.delete(entry);
    }

    public forget(entry: TEntry): void {
        this.loadingEntries.delete(entry);
        this.failures.delete(entry);
    }

    private load(entry: TEntry): void {
        if (this.isLoading(entry)) {
            return;
        }

        const model = entry.model;
        const loading = this.relations
            .load(model)
            .catch((error) => this.onFailed(entry, model, error))
            .finally(() => this.loadingEntries.delete(entry) && this.onLoaded(entry));

        this.loadingEntries.set(entry, loading);
    }

    private onFailed(entry: TEntry, model: Model, cause: unknown): void {
        if (!this.isLoading(entry) || entry.model !== model) {
            return;
        }

        const error = new Error(`Failed loading relations in ${model.url ?? model.static().modelName}`, { cause });

        this.failures.set(entry, { model, error });

        reportErrorInBackground(error);
    }
}
