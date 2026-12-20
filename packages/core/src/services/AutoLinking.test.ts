import { describe, expect, it, vi } from 'vite-plus/test';

import { AutoLinkingService } from './AutoLinking';

describe('AutoLinking', () => {
    const url = 'https://example.com/list';

    it('tries app resolvers before an earlier fallback and uses the fallback on a miss', () => {
        // Arrange
        const autoLinking = new AutoLinkingService();
        const appHandler = vi.fn();
        const fallbackHandler = vi.fn();
        const fallback = vi.fn(() => fallbackHandler);
        const otherUrl = 'https://example.com/other';

        autoLinking.registerResolver('default', fallback);
        autoLinking.registerResolver('lists', (link) => (link === url ? appHandler : null));

        // Act
        const appMatch = autoLinking.captureLink(url);
        const fallbacksAfterAppMatch = fallback.mock.calls.length;
        const fallbackMatch = autoLinking.captureLink(otherUrl);
        const explicitDefault = autoLinking.captureLink(url, 'default');
        const listsOnlyMiss = autoLinking.captureLink(otherUrl, 'lists');

        // Assert
        expect(appMatch).toBe(appHandler);
        expect(fallbacksAfterAppMatch).toBe(0);
        expect(fallbackMatch).toBe(fallbackHandler);
        expect(explicitDefault).toBe(fallbackHandler);
        expect(listsOnlyMiss).toBeNull();
    });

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
