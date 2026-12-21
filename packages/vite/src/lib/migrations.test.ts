import { describe, expect, it } from 'vite-plus/test';

import { generateMigrationsVirtualModule } from './migrations';

describe('Migrations virtual module', () => {
    it('generates a lazy glob for app and module migrations', () => {
        expect(generateMigrationsVirtualModule()).toBe(
            'export default import.meta.glob(["/src/migrations/*.ts","/src/modules/*/migrations/*.ts","!/src/**/migrations/*.test.ts","!/src/**/migrations/index.ts","!/src/**/migrations/next.ts","!/src/**/migrations/next_*.ts"]);',
        );
    });
});
