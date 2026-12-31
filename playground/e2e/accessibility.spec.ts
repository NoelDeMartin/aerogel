import { expect, press, see, test } from '@aerogel/playwright';

test('Skips to content', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Skip to content' }).focus();
    await page.keyboard.press('Enter');

    await expect(page.getByRole('main')).toBeFocused();
});

test('Moves focus to the content after navigating', async ({ page }) => {
    await page.goto('/');
    await press(page, 'Components');
    await see(page, 'Modals');

    await expect(page.getByRole('main')).toBeFocused();
});

test('Respects reduced motion', async ({ page }) => {
    const transitionDuration = () =>
        page.getByRole('dialog').evaluate((dialog) => parseFloat(getComputedStyle(dialog).transitionDuration));

    await page.goto('/components');
    await press(page, 'Alert');
    expect(await transitionDuration()).toBeGreaterThan(0.1);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await transitionDuration()).toBeLessThan(0.001);
});
