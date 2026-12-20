import Events from '@aerogel/core/services/Events';
import type {
    EventListener,
    EventListenerOptions,
    EventWithPayload,
    EventWithoutPayload,
    EventsPayload,
} from '@aerogel/core/services/Events';
import { getCurrentScope, onScopeDispose } from 'vue';

export function useEvent<Event extends EventWithoutPayload>(event: Event, listener: () => unknown): void;
export function useEvent<Event extends EventWithoutPayload>(
    event: Event,
    options: Partial<EventListenerOptions>,
    listener: () => unknown,
): void;
export function useEvent<Event extends EventWithPayload>(
    event: Event,
    listener: EventListener<EventsPayload[Event]>,
): void;
export function useEvent<Event extends EventWithPayload>(
    event: Event,
    options: Partial<EventListenerOptions>,
    listener: EventListener<EventsPayload[Event]>,
): void;

export function useEvent(
    event: string,
    optionsOrListener: Partial<EventListenerOptions> | EventListener,
    listener?: EventListener,
): void {
    // oxlint-disable-next-line typescript/no-explicit-any
    const unsubscribe = Events.on(event as any, optionsOrListener as any, listener as any);

    getCurrentScope() && onScopeDispose(unsubscribe);
}
