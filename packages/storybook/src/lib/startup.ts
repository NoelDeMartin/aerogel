import { Errors } from '@aerogel/core';

export function getStartupErrorsSummary(): string | null {
    if (!Errors.hasStartupErrors) {
        return null;
    }

    const errors = Errors.startupErrors.map(({ title, description }) =>
        description ? `- ${title}: ${description}` : `- ${title}`,
    );

    return `Startup errors:\n${errors.join('\n')}`;
}

export function assertStartupSucceeded(): void {
    const summary = getStartupErrorsSummary();

    if (!summary) {
        return;
    }

    throw new Error(`The application could not start.\n\n${summary}`, { cause: Errors.startupErrors[0]?.error });
}
