import { describe, expect, it, vi } from 'vite-plus/test';

import { AutoLinkingService } from './AutoLinking';

describe('AutoLinking', () => {
    const url = 'https://example.com/list';

    it('skips missing handlers and returns the first matching handler', () => {
        // Arrange
        const autoLinking = new AutoLinkingService();
        const handler = vi.fn();
        const unmatchedResolver = vi.fn(() => null);
        const laterResolver = vi.fn(() => null);

        autoLinking.registerResolver('miss', unmatchedResolver);
        autoLinking.registerResolver('match', () => handler);
        autoLinking.registerResolver('later', laterResolver);

        // Act & Assert
        expect(autoLinking.captureLink(url, ['miss', 'match', 'later'])).toBe(handler);

        // Assert
        expect(unmatchedResolver).toHaveBeenCalledWith(url);
        expect(laterResolver).not.toHaveBeenCalled();
        expect(handler).not.toHaveBeenCalled();
    });

    it('uses all registered resolvers when no names are given', () => {
        // Arrange
        const autoLinking = new AutoLinkingService();
        const handler = vi.fn();

        autoLinking.registerResolver('match', () => handler);

        // Act & Assert
        expect(autoLinking.captureLink(url)).toBe(handler);
    });

    it('filters by individual resolver names', () => {
        // Arrange
        const autoLinking = new AutoLinkingService();
        const ignored = vi.fn(() => null);
        const handler = vi.fn();

        autoLinking.registerResolver('ignored', ignored);
        autoLinking.registerResolver('match', () => handler);

        // Act & Assert
        expect(autoLinking.captureLink(url, 'match')).toBe(handler);
        expect(autoLinking.captureLink(url, ['missing', 'match'])).toBe(handler);
        expect(autoLinking.captureLink(url, 'missing,match')).toBeNull();
        expect(autoLinking.captureLink(url, [])).toBeNull();

        // Assert
        expect(ignored).not.toHaveBeenCalled();
    });
});
