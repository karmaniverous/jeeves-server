import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createPendingRequests,
  PENDING_REQUEST_MAX,
  PENDING_REQUEST_TTL_MS,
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
    vi.advanceTimersByTime(PENDING_REQUEST_TTL_MS - 1000);
    pending.bind(b, 'ann@example.com');
    vi.advanceTimersByTime(2000);
    expect(pending.get(a)).toBeUndefined();
    expect(pending.get(b)).toBeDefined();
  });

  it('holds at most 1,000: storing another drops the oldest', () => {
    expect(PENDING_REQUEST_MAX).toBe(1000);
    const pending = createPendingRequests();
    const first = pending.store(request('https://c.example/first.json'));
    const second = pending.store(request());
    for (let i = 2; i < PENDING_REQUEST_MAX; i++) pending.store(request());
    expect(pending.size).toBe(PENDING_REQUEST_MAX);
    pending.store(request());
    expect(pending.size).toBe(PENDING_REQUEST_MAX);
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
