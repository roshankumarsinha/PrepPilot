/**
 * TEST HELPER: a stand-in for the browser's EventSource (jsdom has none).
 * Tests push events with `FakeEventSource.emit({...})` as if the API had sent them.
 */
import type { AppEventInput } from '@preppilot/shared';

export class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((message: MessageEvent<string>) => void) | null = null;
  closed = false;

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
    queueMicrotask(() => this.onopen?.());
  }

  close(): void {
    this.closed = true;
  }

  /** Sends an event to every open connection. */
  static emit(event: AppEventInput): void {
    const data = JSON.stringify({ at: '2026-11-29T12:00:00.000Z', ...event });
    for (const source of FakeEventSource.instances.filter((s) => !s.closed)) {
      source.onmessage?.(new MessageEvent('message', { data }));
    }
  }

  static reset(): void {
    FakeEventSource.instances = [];
  }
}
