import { withoutProxies } from '@aerogel/reactivity/lib/proxies';
import { describe, expect, it } from 'vite-plus/test';
import { isProxy, reactive, ref } from 'vue';

describe('Proxies', () => {
    it('removes nested proxies', () => {
        // Arrange
        const urls = ref(['https://alice.example/']);
        const user = reactive({ name: 'Alice', storages: [{ url: 'https://alice.example/' }] });

        // Act
        const value = withoutProxies({ user, urls: urls.value });

        // Assert
        expect(structuredClone(value)).toEqual({
            user: { name: 'Alice', storages: [{ url: 'https://alice.example/' }] },
            urls: ['https://alice.example/'],
        });
    });

    it('keeps class instances', () => {
        // Arrange
        const date = new Date();
        const state = reactive({ date });

        // Act
        const value = withoutProxies(state);

        // Assert
        expect(isProxy(value.date)).toBe(false);
        expect(value.date).toBe(date);
    });
});
