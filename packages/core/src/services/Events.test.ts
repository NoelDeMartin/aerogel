import { describe, expect, it } from 'vite-plus/test';

import Events, { EventListenerPriorities } from './Events';

describe('Events', () => {
    it('registers listeners', async () => {
        // Arrange
        let counter = 0;

        Events.on('application-mounted', () => counter++);

        // Act
        await Events.emit('application-mounted');
        await Events.emit('application-mounted');
        await Events.emit('application-mounted');

        // Assert
        expect(counter).toEqual(3);
    });

    it('registers one-time listeners', async () => {
        // Arrange
        const calls: string[] = [];

        Events.once('application-mounted', () => calls.push('second'));
        Events.once('application-mounted', () => calls.push('third'));
        Events.once('application-mounted', { priority: EventListenerPriorities.High }, () => calls.push('first'));
        Events.once('application-mounted', { priority: EventListenerPriorities.Low }, () => calls.push('fourth'));

        // Act
        await Events.emit('application-mounted');
        await Events.emit('application-mounted');
        await Events.emit('application-mounted');

        // Assert
        expect(calls).toEqual(['first', 'second', 'third', 'fourth']);
    });

    it('triggers listeners by priority', async () => {
        // Arrange
        const storage: string[] = [];

        Events.on('application-mounted', () => storage.push('second'));
        Events.on('application-mounted', { priority: EventListenerPriorities.Low }, () => storage.push('third'));
        Events.on('application-mounted', { priority: EventListenerPriorities.High }, () => storage.push('first'));

        // Act
        await Events.emit('application-mounted');

        // Assert
        expect(storage).toEqual(['first', 'second', 'third']);
    });
});
