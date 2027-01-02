import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import type { ViteUserConfig } from 'vitest/config';

const THEMES = ['light', 'dark'];
const PAGES_PER_CORE = 2;
const EXPECTED_WARNINGS = [
    '[@vue/compiler-core] decodeEntities option is passed',
    'ResizeObserver loop completed with undelivered notifications',
];

export function storybookTests(configDir: string): NonNullable<ViteUserConfig['test']> {
    return {
        maxWorkers: navigator.hardwareConcurrency * PAGES_PER_CORE,
        onConsoleLog: (log) => !EXPECTED_WARNINGS.some((warning) => log.includes(warning)),
        projects: THEMES.map((theme) => ({
            extends: true,
            plugins: [storybookTest({ configDir, initialGlobals: { theme } })],
            test: {
                name: theme,
                isolate: false,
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
