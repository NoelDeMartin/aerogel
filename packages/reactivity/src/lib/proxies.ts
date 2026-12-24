import { isPlainObject } from '@noeldemartin/utils';
import { isProxy, toRaw } from 'vue';

export function withoutProxies<T>(value: T): T {
    const raw = isProxy(value) ? toRaw(value) : value;

    if (Array.isArray(raw)) {
        return raw.map(withoutProxies) as T;
    }

    if (isPlainObject(raw)) {
        return Object.fromEntries(Object.entries(raw).map(([key, item]) => [key, withoutProxies(item)])) as T;
    }

    return raw;
}
