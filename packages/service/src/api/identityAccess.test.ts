/**
 * `refuseIdentity`: what each access option refuses of each identity kind (Decisions 12, 28, 29, 38, 48), including `sessionOnly` (`revokeSessions`; the MCP-key routes in T18), and, for a grant, the resource and the level the entry's `kind` needs (spec 3.19 §5.3; Decisions 127, 128, 134, 141).
 */

import { describe, expect, it } from 'vitest';

import type { Identity, IdentityKind } from '../auth/credentials.js';
import { scopes } from '../testing/authFixture.js';
import {
  ACCESS_TOKEN_ROUTE_ERROR,
  bearerRequiredError,
  MCP_KEY_ROUTE_ERROR,
  missingPermissionError,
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
  sessionOnly: false,
  bearerOnly: false,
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
    expect(refusal(access({ resource: 'mcp' }), identity('mcpKey'))).toBeNull();
  });

  it('admits only a session on a sessionOnly entry', () => {
    const sessionOnly = access({ sessionOnly: true, resource: 'mcp' });
    expect(KINDS.map((k) => refusal(sessionOnly, identity(k)))).toEqual([
      null,
      SESSION_REQUIRED_ERROR,
      SESSION_REQUIRED_ERROR,
      SESSION_REQUIRED_ERROR,
    ]);
  });

  it('admits only an mcp bearer on a bearerOnly entry, naming the level', () => {
    const bearerOnly = access({ bearerOnly: true, resource: 'mcp' });
    expect(KINDS.map((k) => refusal(bearerOnly, identity(k)))).toEqual([
      bearerRequiredError('read'),
      bearerRequiredError('read'),
      bearerRequiredError('read'),
      null,
    ]);
    expect(() => {
      refuseIdentity(bearerOnly, identity('session'), 'write');
    }).toThrow(bearerRequiredError('write'));
    expect(bearerRequiredError('write')).toContain('write permission');
  });

  it('refuses scoped identities and every MCP key on admin entries', () => {
    const admin = access({ class: 'admin', resource: 'mcp' });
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

describe('refuseIdentity: resources and permission levels (spec 3.19 §5.3)', () => {
  const grant = (
    permission: Identity['permission'],
    resource: Identity['resource'] | null = 'mcp',
  ): Identity => ({
    ...identity('grant'),
    scopes: [scopes(['/r/**'])],
    ...(resource === null ? {} : { resource }),
    ...(permission ? { permission } : {}),
    grantId: 'A'.repeat(22),
  });
  const mcp = access({ resource: 'mcp' });

  /** The message for a level and kind, or null when admitted. */
  const atLevel = (
    who: Identity,
    kind: 'read' | 'write' | 'destructive',
    a: RouteAccess = mcp,
  ): string | null => {
    try {
      refuseIdentity(a, who, kind);
      return null;
    } catch (err) {
      expect(err).toMatchObject({ code: 'SERVER_FORBIDDEN', statusCode: 403 });
      return (err as Error).message;
    }
  };

  it.each([
    ['read', 'read', null],
    ['read', 'write', missingPermissionError('write', 'read')],
    ['read', 'destructive', missingPermissionError('destructive', 'read')],
    ['write', 'read', null],
    ['write', 'write', null],
    ['write', 'destructive', missingPermissionError('destructive', 'write')],
    ['destructive', 'read', null],
    ['destructive', 'write', null],
    ['destructive', 'destructive', null],
  ] as const)('a %s grant on a %s entry: %s', (level, kind, expected) => {
    expect(atLevel(grant(level), kind)).toBe(expected);
  });

  it('names the missing permission and what to do', () => {
    expect(missingPermissionError('destructive', 'write')).toBe(
      'This needs the destructive permission, and this connection was granted write: reconnect the app and allow destructive to do this',
    );
  });

  it('admits an MCP key at every level (Decision 134), with or without its level set', () => {
    for (const kind of ['read', 'write', 'destructive'] as const) {
      expect(atLevel(identity('mcpKey'), kind)).toBeNull();
      expect(
        atLevel(
          { ...identity('mcpKey'), resource: 'mcp', permission: 'destructive' },
          kind,
        ),
      ).toBeNull();
    }
  });

  it('holds a grant without a level to read (fail closed)', () => {
    expect(atLevel(grant(undefined), 'read')).toBeNull();
    expect(atLevel(grant(undefined), 'write')).toBe(
      missingPermissionError('write', 'read'),
    );
  });

  it('refuses a grant on an entry of no resource, by its own message', () => {
    expect(atLevel(grant('destructive'), 'read', access())).toBe(
      ACCESS_TOKEN_ROUTE_ERROR,
    );
    expect(atLevel(grant('destructive', null), 'read', access())).toBe(
      ACCESS_TOKEN_ROUTE_ERROR,
    );
  });

  it('checks the level of no other identity', () => {
    for (const kind of ['session', 'machineKey', 'loginSeedKey'] as const)
      expect(atLevel(identity(kind), 'destructive', access())).toBeNull();
  });
});
