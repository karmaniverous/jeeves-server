import { describe, expect, it } from 'vitest';

import type { Identity, IdentityKind } from '../auth/credentials.js';
import { scopes } from '../testing/authFixture.js';
import { missingPermissionError, refuseIdentity } from './identityAccess.js';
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

  it(
    'holds a grant without a level to read (fail closed)',
    {
      meta: {
        harm: 'access',
        catches: 'A connection whose level is not known gets more than read.',
      },
    },
    () => {
      expect(atLevel(grant(undefined), 'read')).toBeNull();
      expect(atLevel(grant(undefined), 'write')).toBe(
        missingPermissionError('write', 'read'),
      );
    },
  );
});
