import {
    clearResumeAttempt,
    markResumeAttempt,
    resumeAttemptKey,
    shouldResumeLogin,
} from '@aerogel/plugin-solid/auth/session/resume';
import { FakeLocalStorageInstance } from '@noeldemartin/testing';
import { describe, expect, it } from 'vite-plus/test';

describe('resume helpers', () => {
    it('allows one resume attempt per tab while online', () => {
        // Arrange
        const tab = new FakeLocalStorageInstance();

        // Assert - Before attempt
        expect(shouldResumeLogin(false, tab)).toBe(false);
        expect(shouldResumeLogin(true, tab)).toBe(true);

        // Act - Attempt
        markResumeAttempt(tab);

        // Assert - Attempt
        expect(tab.getItem(resumeAttemptKey())).not.toBeNull();
        expect(shouldResumeLogin(true, tab)).toBe(false);

        // Act - Clear
        clearResumeAttempt(tab);

        // Assert - Clear
        expect(shouldResumeLogin(true, tab)).toBe(true);
    });
});
