export async function yieldToBrowser(): Promise<void> {
    const { scheduler } = globalThis as { scheduler?: { yield?(): Promise<void> } };

    await scheduler?.yield?.();
}
