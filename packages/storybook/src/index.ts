import { AppLayout, Events, bootstrapApplication, destroyServices, modals, resetPiniaStore } from '@aerogel/core';
import type { AerogelApp } from '@aerogel/core';
import { setup as setupStorybook } from '@storybook/vue3-vite';
import type { Decorator, Preview } from '@storybook/vue3-vite';
import { InMemorySolidEngine, bootCoreModels, resetModelListeners, setRemoteEngine } from 'soukai-bis';

import { resetStoryLoading, waitUntilStorySettled } from './lib';
import { assertStartupSucceeded } from './lib/startup';

export * from './components';
export * from './composables';
export * from './lib';

globalThis.__aerogelStorybook__ = true;

const CONTENT_BEHIND_OPEN_OVERLAYS = '[data-aria-hidden="true"]';
const A11Y_RULES_NOT_APPLICABLE_TO_COMPONENTS = {
    'landmark-one-main': { enabled: false },
    'page-has-heading-one': { enabled: false },
};

function setupApp(aerogelInstance: AerogelApp): void {
    setupStorybook(async (vueInstance) => {
        Events.reset();
        modals.value.forEach((modal) => modal.remove());

        resetPiniaStore();
        resetModelListeners();
        bootCoreModels({ reset: true });
        setRemoteEngine(new InMemorySolidEngine());

        await destroyServices();
        await bootstrapApplication(vueInstance, aerogelInstance.options);
        await Events.emit('application-mounted');

        assertStartupSucceeded();
    });
}

export const decorators: Decorator[] = [
    () => ({
        components: { AppLayout },
        template:
            '<AppLayout footer-hidden><div data-story-content style="display: contents"><story/></div></AppLayout>',
    }),
    (story, { globals }) => {
        document.documentElement.classList.toggle('dark', globals.theme === 'dark');

        return story();
    },
];

export const globalTypes: NonNullable<Preview['globalTypes']> = {
    theme: {
        description: 'Color scheme',
        toolbar: {
            dynamicTitle: true,
            items: [
                { value: 'light', title: 'Light mode', icon: 'sun' },
                { value: 'dark', title: 'Dark mode', icon: 'moon' },
            ],
        },
    },
};

export const initialGlobals: NonNullable<Preview['initialGlobals']> = {
    theme: 'light',
};

export const parameters: NonNullable<Preview['parameters']> = {
    a11y: {
        test: 'error',
        context: { exclude: [CONTENT_BEHIND_OPEN_OVERLAYS] },
        options: {
            rules: A11Y_RULES_NOT_APPLICABLE_TO_COMPONENTS,
        },
    },
};

export const preview: Pick<Preview, 'afterEach' | 'decorators' | 'globalTypes' | 'initialGlobals' | 'parameters'> = {
    afterEach: async ({ parameters: { loading } }) => {
        try {
            await waitUntilStorySettled({ loading });
        } finally {
            resetStoryLoading();
        }
    },
    decorators,
    globalTypes,
    initialGlobals,
    parameters,
};

export function setup(app: AerogelApp): void;
export function setup(loadApp: () => Promise<AerogelApp>): Promise<void>;
export function setup(appOrLoader: AerogelApp | (() => Promise<AerogelApp>)): void | Promise<void> {
    if (typeof appOrLoader === 'function') {
        return appOrLoader().then(setupApp);
    }

    setupApp(appOrLoader);
}
