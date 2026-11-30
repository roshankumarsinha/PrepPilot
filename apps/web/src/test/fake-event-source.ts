/**
 * TEST HELPER: a stand-in for the browser's EventSource (jsdom has none).
 * Tests push events with `FakeEventSource.emit({...})` as if the API had sent them.
 */
import type { AppEventInput } from '@preppilot/shared';

/** Pretends to be the event stream (see the header). */
export class FakeEventSource {
  /** Every connection opened during the current test. */
  static instances: FakeEventSource[] = [];
  /** Set by the app; called right after the fake "connects". */
  onopen: (() => void) | null = null;
  /** Set by the app; not called by the fake. */
  onerror: (() => void) | null = null;
  /** Set by the app; called with every emitted event. */
  onmessage: ((message: MessageEvent<string>) => void) | null = null;
  /** Whether the app closed this connection. */
  closed = false;

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
    queueMicrotask(() => this.onopen?.());
  }

  /** Called by the app when it no longer needs the stream. */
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

  /** Forgets every connection; called before each test. */
  static reset(): void {
    FakeEventSource.instances = [];
  }
}
