import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CODE_MEMORY_MS,
  type CodeBinding,
  createAuthorizationCodes,
} from './codes.js';

const binding: CodeBinding = {
  clientId: 'https://c.example/c.json',
  clientName: 'C',
  redirectUri: 'https://c.example/cb',
  codeChallenge: 'x'.repeat(43),
  resource: 'mcp',
  permission: 'write',
  insider: 'ann@example.com',
  offlineAccess: true,
};

describe('createAuthorizationCodes', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('issues opaque codes that redeem once to their binding', () => {
    const codes = createAuthorizationCodes();
    const code = codes.issue(binding, 1000);
    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(codes.redeem(code, 1000)).toEqual({
      status: 'fresh',
      binding,
      issuedAt: 1000,
    });
    expect(codes.redeem(code, 1000)).toEqual({ status: 'used' });
  });

  it('knows nothing of a code it never issued', () => {
    expect(createAuthorizationCodes().redeem('nope', 0)).toEqual({
      status: 'unknown',
    });
  });

  it('redeems within 60 seconds only, and uses up a late code', () => {
    const codes = createAuthorizationCodes();
    const inTime = codes.issue(binding, 0);
    const late = codes.issue(binding, 0);
    // 60 seconds (spec §5.1 point 5), written out rather than read back.
    expect(codes.redeem(inTime, 59_999).status).toBe('fresh');
    expect(codes.redeem(late, 60_000).status).toBe('unknown');
    expect(codes.redeem(late, 60_000).status).toBe('used');
  });

  it('names the grant a used code created', () => {
    const codes = createAuthorizationCodes();
    const code = codes.issue(binding, 0);
    codes.redeem(code, 0);
    expect(codes.recordGrant(code, 'grant-1')).toBe(false);
    expect(codes.recordGrant('unknown', 'grant-2')).toBe(false);
    expect(codes.redeem(code, 0)).toEqual({
      status: 'used',
      grantId: 'grant-1',
    });
  });

  it('tells the exchange when its code was presented again meanwhile', () => {
    const codes = createAuthorizationCodes();
    const code = codes.issue(binding, 0);
    codes.redeem(code, 0);
    expect(codes.redeem(code, 0)).toEqual({ status: 'used' });
    expect(codes.recordGrant(code, 'grant-1')).toBe(true);
  });

  it('forgets a code 10 minutes after it was issued', () => {
    vi.useFakeTimers();
    const codes = createAuthorizationCodes();
    const code = codes.issue(binding, 0);
    codes.redeem(code, 0);
    vi.advanceTimersByTime(CODE_MEMORY_MS + 1);
    expect(codes.redeem(code, CODE_MEMORY_MS + 1).status).toBe('unknown');
  });
});
