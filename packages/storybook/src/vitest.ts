import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import type { ViteUserConfig } from 'vitest/config';

const THEMES = ['light', 'dark'];

export function storybookTests(configDir: string): NonNullable<ViteUserConfig['test']> {
    return {
        projects: THEMES.map((theme) => ({
            extends: true,
            plugins: [storybookTest({ configDir, initialGlobals: { theme } })],
            test: {
                name: theme,
                testTimeout: 30000,
                browser: {
                    enabled: true,
                    headless: true,
                    provider: playwright(),
                    instances: [{ browser: 'chromium' }],
                },
            },
        })),
    };
}
