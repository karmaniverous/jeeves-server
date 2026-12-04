/**
 * `refuseIdentity`: what each access option refuses of each identity kind (Decisions 12, 28, 29, 38, 48), including `sessionOnly` (`revokeSessions`; the MCP-key routes in T18).
 */

import { describe, expect, it } from 'vitest';

import type { Identity, IdentityKind } from '../auth/credentials.js';
import { scopes } from '../testing/authFixture.js';
import {
  MCP_KEY_ROUTE_ERROR,
  refuseIdentity,
  requireSession,
  SCOPED_MACHINE_KEY_ERROR,
  SESSION_REQUIRED_ERROR,
  UNSCOPED_INSIDER_REQUIRED_ERROR,
} from './identityAccess.js';
import type { RouteAccess } from './routeAccess.js';

const identity = (kind: IdentityKind, scoped = false): Identity => ({
  kind,
  name: kind === 'machineKey' ? 'primary' : 'alice@example.com',
  seed: 'seed',
  scopes: scoped || kind === 'mcpKey' ? [scopes(['/r/**'])] : [],
});

const access = (options: Partial<RouteAccess> = {}): RouteAccess => ({
  class: 'insider',
  loginSeedKey: false,
  noScopedMachineKey: false,
  mcpKey: false,
  sessionOnly: false,
  ...options,
});

/** The message `refuseIdentity` throws with, or null when it admits. */
function refusal(a: RouteAccess, i: Identity): string | null {
  try {
    refuseIdentity(a, i);
    return null;
  } catch (err) {
    expect(err).toMatchObject({ code: 'SERVER_FORBIDDEN', statusCode: 403 });
    return (err as Error).message;
  }
}

const KINDS: IdentityKind[] = [
  'session',
  'machineKey',
  'loginSeedKey',
  'mcpKey',
];

describe('refuseIdentity', () => {
  it('refuses an MCP key, and only an MCP key, without the mcpKey option', () => {
    expect(KINDS.map((k) => refusal(access(), identity(k)))).toEqual([
      null,
      null,
      null,
      MCP_KEY_ROUTE_ERROR,
    ]);
    expect(refusal(access({ mcpKey: true }), identity('mcpKey'))).toBeNull();
  });

  it('admits only a session on a sessionOnly entry', () => {
    const sessionOnly = access({ sessionOnly: true, mcpKey: true });
    expect(KINDS.map((k) => refusal(sessionOnly, identity(k)))).toEqual([
      null,
      SESSION_REQUIRED_ERROR,
      SESSION_REQUIRED_ERROR,
      SESSION_REQUIRED_ERROR,
    ]);
  });

  it('refuses scoped identities and every MCP key on admin entries', () => {
    const admin = access({ class: 'admin', mcpKey: true });
    expect(refusal(admin, identity('session'))).toBeNull();
    expect(refusal(admin, identity('session', true))).toBe(
      UNSCOPED_INSIDER_REQUIRED_ERROR,
    );
    expect(refusal(admin, identity('mcpKey'))).toBe(
      UNSCOPED_INSIDER_REQUIRED_ERROR,
    );
  });

  it('refuses only scoped machine keys on noScopedMachineKey entries', () => {
    const unscopedOnly = access({ noScopedMachineKey: true });
    expect(refusal(unscopedOnly, identity('machineKey'))).toBeNull();
    expect(refusal(unscopedOnly, identity('session', true))).toBeNull();
    expect(refusal(unscopedOnly, identity('machineKey', true))).toBe(
      SCOPED_MACHINE_KEY_ERROR,
    );
  });
});

describe('requireSession', () => {
  it('returns a browser session with its email', () => {
    const session = { ...identity('session'), email: 'alice@example.com' };
    expect(requireSession(session)).toMatchObject({
      kind: 'session',
      email: 'alice@example.com',
    });
  });

  it.each([
    ['no identity', undefined],
    ['a session without an email', identity('session')],
    ['an MCP key', { ...identity('mcpKey'), email: 'alice@example.com' }],
    ['a machine key', identity('machineKey')],
  ])('refuses %s', (_what, who) => {
    expect(() => requireSession(who)).toThrow(SESSION_REQUIRED_ERROR);
  });
});
