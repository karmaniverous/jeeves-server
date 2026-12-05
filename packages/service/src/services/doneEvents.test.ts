/**
 * `logDoneEvent`: passes the event on, and reports a log that can't be written on the console instead of throwing.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ fail: false, events: [] as unknown[] }));
vi.mock('./operationEvents.js', () => ({
  logOperationEvent: (event: unknown) => {
    if (state.fail) throw new Error('disk full');
    state.events.push(event);
  },
}));

const { logDoneEvent } = await import('./doneEvents.js');

const moved = {
  kind: 'path_moved' as const,
  actor: 'a@example.com',
  paths: ['/j/a', '/j/b'],
  entries: 2,
  userConfirmed: true,
};
const written = {
  kind: 'file_written' as const,
  actor: 'a@example.com',
  path: '/j/a.md',
  size: 1,
  sha256: '0'.repeat(64),
};

afterEach(() => {
  state.fail = false;
  state.events.length = 0;
  vi.restoreAllMocks();
});

describe('logDoneEvent', () => {
  it('logs the event', () => {
    logDoneEvent(moved);
    expect(state.events).toEqual([moved]);
  });

  it.each([
    [moved, '[events] path_moved of /j/a, /j/b was not logged:'],
    [written, '[events] file_written of /j/a.md was not logged:'],
  ])('reports a failed log and does not throw', (event, message) => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    state.fail = true;
    expect(() => {
      logDoneEvent(event);
    }).not.toThrow();
    expect(said).toHaveBeenCalledWith(message, 'disk full');
  });
});
