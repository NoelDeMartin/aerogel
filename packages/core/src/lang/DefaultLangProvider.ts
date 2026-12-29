import { isDevelopment } from '@noeldemartin/utils';

import type { LangProvider } from './Lang';
import { replaceParameters } from './parameters';

export default class DefaultLangProvider implements LangProvider {
    constructor(
        private locale: string,
        private fallbackLocale: string,
    ) {}

    public getLocale(): string {
        return this.locale;
    }

    public async setLocale(locale: string): Promise<void> {
        this.locale = locale;
    }

    public getFallbackLocale(): string {
        return this.fallbackLocale;
    }

    public async setFallbackLocale(fallbackLocale: string): Promise<void> {
        this.fallbackLocale = fallbackLocale;
    }

    public getLocales(): string[] {
        return ['en'];
    }

    public translate(key: string): string {
        // oxlint-disable-next-line no-console
        isDevelopment() && console.warn('Lang provider is missing');

        return key;
    }

    public translateWithDefault(
        _: string,
        defaultMessage: string,
        parameters?: Record<string, unknown> | number,
    ): string {
        // oxlint-disable-next-line no-console
        isDevelopment() && console.warn('Lang provider is missing');

        return replaceParameters(defaultMessage, parameters);
    }
}
