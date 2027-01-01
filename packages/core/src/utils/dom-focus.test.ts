import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { getFocusedTarget, restoreLostFocus } from './dom';

describe('DOM focus', () => {
    const button = document.createElement('button');
    const otherButton = document.createElement('button');
    const heading = document.createElement('h1');

    beforeEach(() => {
        document.body.replaceChildren(button, otherButton, heading);
    });

    it('gets focused targets', () => {
        // Arrange
        const targets: (HTMLElement | null)[] = [];

        button.addEventListener('click', (event) => targets.push(getFocusedTarget(event)));

        // Act
        button.click();
        button.focus();
        button.click();

        // Assert
        expect(targets).toEqual([null, button]);
    });

    it('restores lost focus', async () => {
        // Arrange
        button.focus();
        button.remove();

        // Act
        await restoreLostFocus(() => heading);

        // Assert
        expect(document.activeElement).toBe(heading);
    });

    it('respects focus moved elsewhere', async () => {
        // Arrange
        button.focus();
        button.remove();
        otherButton.focus();

        // Act
        await restoreLostFocus(() => heading);

        // Assert
        expect(document.activeElement).toBe(otherButton);
    });
});
