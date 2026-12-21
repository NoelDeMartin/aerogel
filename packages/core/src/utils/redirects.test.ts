import { discardRedirectRoute, pullRedirectRoute, rememberRedirectRoute } from '@aerogel/core';
import Aerogel from 'virtual:aerogel';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

describe('redirects', () => {
    beforeEach(() => {
        history.replaceState(null, '', '/');
        Aerogel.basePath = '/';
    });

    it('remembers and pulls an explicit route once', () => {
        // Arrange
        rememberRedirectRoute({ path: '/posts/42', query: { tab: 'comments' }, hash: '#top' });

        // Act
        const route = pullRedirectRoute();

        // Assert
        expect(route).toEqual({ path: '/posts/42', query: { tab: 'comments' }, hash: '#top' });
        expect(pullRedirectRoute()).toBeNull();
    });

    it('discards a remembered route', () => {
        // Arrange
        rememberRedirectRoute({ path: '/discarded' });

        // Act
        discardRedirectRoute();

        // Assert
        expect(pullRedirectRoute()).toBeNull();
    });

    it('captures current location and strips OIDC query parameters', () => {
        // Arrange
        history.replaceState(
            null,
            '',
            '/posts/42?tab=comments&code=abc&state=xyz&error=access_denied&error_description=nope&iss=https://idp.example#section',
        );

        // Act
        rememberRedirectRoute();

        // Assert
        expect(pullRedirectRoute()).toEqual({
            path: '/posts/42',
            query: { tab: 'comments' },
            hash: '#section',
        });
    });

    it('strips Aerogel.basePath from the captured pathname', () => {
        // Arrange
        Aerogel.basePath = '/app/';
        history.replaceState(null, '', '/app/posts/42?foo=bar#hash');

        // Act
        rememberRedirectRoute();

        // Assert
        expect(pullRedirectRoute()).toEqual({
            path: '/posts/42',
            query: { foo: 'bar' },
            hash: '#hash',
        });
    });

    it('preserves an already-stored redirect route when capturing from location', () => {
        // Arrange
        rememberRedirectRoute({ path: '/posts/42', query: { tab: 'details' }, hash: '#top' });
        history.replaceState(null, '', '/?state=abc&error=login_required');

        // Act
        rememberRedirectRoute();

        // Assert
        expect(pullRedirectRoute()).toEqual({
            path: '/posts/42',
            query: { tab: 'details' },
            hash: '#top',
        });
    });

    it('overwrites an already-stored redirect route when overwrite is true', () => {
        // Arrange
        rememberRedirectRoute({ path: '/posts/old' });
        history.replaceState(null, '', '/posts/current?tab=settings#sec');

        // Act
        rememberRedirectRoute(undefined, { overwrite: true });

        // Assert
        expect(pullRedirectRoute()).toEqual({
            path: '/posts/current',
            query: { tab: 'settings' },
            hash: '#sec',
        });
    });
});
