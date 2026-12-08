import { test as baseTest, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { setupEnv } from './env';
import { setupErrorListener } from './errors';

async function newPage(source: Browser | BrowserContext | Page, options: CreatePageOptions): Promise<Page | undefined> {
    if (!('context' in source) && !('browser' in source)) {
        return source.newPage({ baseURL: baseTest.info().project.use.baseURL });
    }

    if (options.isolated) {
        const browser = 'context' in source ? source.context().browser() : source.browser();

        return browser?.newPage({ baseURL: baseTest.info().project.use.baseURL });
    }

    return 'context' in source ? source.context().newPage() : source.newPage();
}

export interface CreatePageOptions {
    isolated?: boolean;
}

export async function createPage(source: Browser): Promise<Page>;
export async function createPage(source: BrowserContext | Page, options?: CreatePageOptions): Promise<Page>;
export async function createPage(
    source: Browser | BrowserContext | Page,
    options: CreatePageOptions = {},
): Promise<Page> {
    const page = await newPage(source, options);

    if (!page) {
        throw new Error('Could not create a new page');
    }

    await setupPage(page);

    return page;
}

export async function setupPage(page: Page): Promise<void> {
    await setupEnv(page);
    await setupErrorListener(page);
}
