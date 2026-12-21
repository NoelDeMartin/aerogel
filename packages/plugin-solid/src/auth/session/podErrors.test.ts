import { isRefusedByPod } from '@aerogel/plugin-solid/auth/session/podErrors';
import { NetworkRequestFailed, Unauthorized, UnsuccessfulNetworkRequest } from '@noeldemartin/solid-utils';
import { describe, expect, it } from 'vite-plus/test';

describe('podErrors', () => {
    const profileUrl = 'https://alice.example/profile/card';

    it('treats Unauthorized as refused by pod', () => {
        expect(isRefusedByPod(new Unauthorized(profileUrl))).toBe(true);
    });

    it.each([400, 401, 403])('treats wrapped %i network responses as refused by pod', (status) => {
        expect(isRefusedByPod(networkRequestFailed(status))).toBe(true);
    });

    it.each([404, 500, 502, 503])('treats wrapped %i network responses as unreachable', (status) => {
        expect(isRefusedByPod(networkRequestFailed(status))).toBe(false);
    });

    it('treats generic network and parse errors as unreachable', () => {
        expect(isRefusedByPod(new TypeError('Failed to fetch'))).toBe(false);
        expect(isRefusedByPod(new Error('Invalid turtle'))).toBe(false);
    });

    function networkRequestFailed(status: number): NetworkRequestFailed {
        return new NetworkRequestFailed(profileUrl, {
            cause: new UnsuccessfulNetworkRequest(profileUrl, new Response(null, { status })),
        });
    }
});
