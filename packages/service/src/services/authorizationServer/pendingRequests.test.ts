import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createPendingRequests,
  type PendingRequest,
} from './pendingRequests.js';

const request = (clientId = 'https://c.example/c.json'): PendingRequest => ({
  clientId,
  clientName: 'C',
  redirectUri: 'https://c.example/cb',
  codeChallenge: 'x'.repeat(43),
  resource: 'mcp',
  maxPermission: 'destructive',
  offlineAccess: false,
});

describe('createPendingRequests', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds a request under a random id until it is consumed, once', () => {
    const pending = createPendingRequests();
    const id = pending.store(request());
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(pending.store(request())).not.toBe(id);
    expect(pending.get(id)).toEqual(request());
    expect(pending.consume(id)).toEqual(request());
    expect(pending.consume(id)).toBeUndefined();
    expect(pending.get(id)).toBeUndefined();
  });

  it('binds a request to an insider (lower case), and not one that is gone', () => {
    const pending = createPendingRequests();
    const id = pending.store(request());
    expect(pending.bind(id, 'Ann@Example.com')?.insider).toBe(
      'ann@example.com',
    );
    expect(pending.get(id)?.insider).toBe('ann@example.com');
    expect(pending.bind('nope', 'ann@example.com')).toBeUndefined();
  });

  it('forgets a request after 15 minutes; binding starts them again', () => {
    vi.useFakeTimers();
    const pending = createPendingRequests();
    const a = pending.store(request());
    const b = pending.store(request());
    // 15 minutes (spec §5.1 point 3), written out rather than read back.
    vi.advanceTimersByTime(15 * 60_000 - 1000);
    pending.bind(b, 'ann@example.com');
    vi.advanceTimersByTime(1001);
    expect(pending.get(a)).toBeUndefined();
    expect(pending.get(b)).toBeDefined();
  });

  it('holds at most 1,000: storing another drops the oldest', () => {
    const pending = createPendingRequests();
    const first = pending.store(request('https://c.example/first.json'));
    const second = pending.store(request());
    // 1,000 (spec §5.1 point 3), written out rather than read back.
    for (let i = 2; i < 1000; i++) pending.store(request());
    expect(pending.size).toBe(1000);
    pending.store(request());
    expect(pending.size).toBe(1000);
    expect(pending.get(first)).toBeUndefined();
    expect(pending.get(second)).toBeDefined();
  });

  it('keeps a request bound for consent when older ones are dropped', () => {
    const pending = createPendingRequests(2);
    const shown = pending.store(request());
    const other = pending.store(request());
    pending.bind(shown, 'ann@example.com');
    pending.store(request());
    expect(pending.get(other)).toBeUndefined();
    expect(pending.get(shown)?.insider).toBe('ann@example.com');
  });
});
