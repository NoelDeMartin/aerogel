import type { StorybookConfig } from '@storybook/vue3-vite';

const config: StorybookConfig = {
    stories: ['../../packages/*/src/**/*.stories.tsx', '../src/**/*.stories.tsx'],
    addons: [
        ...(process.env.VITEST ? [] : ['@storybook/addon-docs']),
        '@storybook/addon-a11y',
        '@storybook/addon-vitest',
    ],
    framework: {
        name: '@storybook/vue3-vite',
        options: {
            docgen: {
                plugin: 'vue-component-meta',
                tsconfig: 'tsconfig.json',
            },
        },
    },
    core: {
        disableTelemetry: true,
    },
    features: {
        backgrounds: false,
        sidebarOnboardingChecklist: false,
    },
};

export default config;
