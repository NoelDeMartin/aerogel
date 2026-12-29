import { describe, expect, it } from 'vite-plus/test';

import DefaultLangProvider from './DefaultLangProvider';

describe('DefaultLangProvider', () => {
    it('replaces parameters in default messages', () => {
        // Arrange
        const provider = new DefaultLangProvider('en', 'en');

        // Act
        const result = provider.translateWithDefault('ui.progressCount', '{completed} of {total}', {
            total: 300,
            completed: 12,
        });

        // Assert
        expect(result).toBe('12 of 300');
    });

    it('keeps placeholders without parameters', () => {
        // Arrange
        const provider = new DefaultLangProvider('en', 'en');

        // Act
        const result = provider.translateWithDefault('greet', 'Hello, {name}!');

        // Assert
        expect(result).toBe('Hello, {name}!');
    });

    it('uses plurals in default messages', () => {
        // Arrange
        const provider = new DefaultLangProvider('en', 'en');
        const defaultMessage = 'No apples | One apple | {n} apples';

        // Act & Assert
        expect(provider.translateWithDefault('apples', defaultMessage, 0)).toBe('No apples');
        expect(provider.translateWithDefault('apples', defaultMessage, 1)).toBe('One apple');
        expect(provider.translateWithDefault('apples', defaultMessage, 5)).toBe('5 apples');
    });
});
