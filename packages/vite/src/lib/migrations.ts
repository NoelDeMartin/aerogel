export function generateMigrationsVirtualModule(): string {
    const patterns = [
        '/src/migrations/*.ts',
        '/src/modules/*/migrations/*.ts',
        '!/src/**/migrations/*.test.ts',
        '!/src/**/migrations/index.ts',
        '!/src/**/migrations/next.ts',
        '!/src/**/migrations/next_*.ts',
    ];

    return `export default import.meta.glob(${JSON.stringify(patterns)});`;
}
