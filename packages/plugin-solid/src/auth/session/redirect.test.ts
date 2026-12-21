import {
    classifyProviderError,
    getProviderError,
    isReturningFromProvider,
} from '@aerogel/plugin-solid/auth/session/redirect';
import AuthenticationFailedError from '@aerogel/plugin-solid/errors/AuthenticationFailedError';
import { describe, expect, it } from 'vite-plus/test';

describe('redirect helpers', () => {
    it('detects provider return URLs', () => {
        expect(isReturningFromProvider('https://app.example/?state=abc&code=123')).toBe(true);
        expect(isReturningFromProvider('https://app.example/?state=abc&error=access_denied')).toBe(true);
        expect(isReturningFromProvider('https://app.example/?state=abc')).toBe(false);
        expect(isReturningFromProvider('https://app.example/?code=123')).toBe(false);
        expect(isReturningFromProvider('https://app.example/')).toBe(false);
    });

    it('extracts provider errors from URLs', () => {
        expect(getProviderError('https://app.example/?state=abc&error=access_denied&error_description=Nope')).toEqual({
            code: 'access_denied',
            description: 'Nope',
        });
        expect(getProviderError('https://app.example/?state=abc&code=123')).toBeNull();
    });

    it.each(['login_required', 'interaction_required', 'consent_required', 'account_selection_required'])(
        'classifies %s as expired',
        (code) => {
            expect(classifyProviderError(code)).toEqual({ kind: 'expired' });
        },
    );

    it('classifies access_denied as cancelled', () => {
        expect(classifyProviderError('access_denied')).toEqual({ kind: 'cancelled' });
    });

    it('classifies other error codes as provider-error with AuthenticationFailedError', () => {
        const result = classifyProviderError('server_error', 'Upstream failed');

        expect(result).toEqual({ kind: 'provider-error', error: expect.any(AuthenticationFailedError) });
        expect(result).toMatchObject({
            error: { message: expect.stringContaining('server_error'), description: 'Upstream failed' },
        });
    });
});
