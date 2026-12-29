import { toString } from '@noeldemartin/utils';

export function replaceParameters(message: string, parameters: Record<string, unknown> | number = {}): string {
    if (typeof parameters === 'number') {
        const plurals = message.split('|').map((plural) => plural.trim());
        const pluralMessage = plurals[parameters] ?? plurals[2] ?? message;

        return replaceParameters(pluralMessage, { n: parameters });
    }

    return message.replace(/\{\s*(\w+)\s*\}/g, (placeholder, name) =>
        Object.hasOwn(parameters, name) ? toString(parameters[name]) : placeholder,
    );
}
