import { describe, expect, it } from 'vitest';

import {
  grantSchema,
  permissionIncludes,
  PERMISSIONS,
  RESOURCES,
} from './grantSchemas.js';

const hash = 'a'.repeat(64);
const grant = {
  id: 'AAAAAAAAAAAAAAAAAAAAAA',
  insider: 'ann@example.com',
  clientId: 'https://claude.ai/oauth/claude-client.json',
  clientName: 'Claude',
  resource: 'mcp',
  permission: 'write',
  refresh: {
    current: hash,
    previous: 'b'.repeat(64),
    rotatedAt: '2026-12-07T12:00:00.000Z',
  },
  createdAt: '2026-12-07T11:00:00.000Z',
  lastRefreshedAt: '2026-12-07T12:00:00.000Z',
};

describe('permissions (Decision 141)', () => {
  it('are three levels in order', () => {
    expect(PERMISSIONS).toEqual(['read', 'write', 'destructive']);
  });

  it.each([
    ['read', 'read', true],
    ['read', 'write', false],
    ['read', 'destructive', false],
    ['write', 'read', true],
    ['write', 'write', true],
    ['write', 'destructive', false],
    ['destructive', 'read', true],
    ['destructive', 'write', true],
    ['destructive', 'destructive', true],
  ] as const)('%s includes %s: %s', (level, needed, expected) => {
    expect(permissionIncludes(level, needed)).toBe(expected);
  });
});

describe('RESOURCES (Decision 127)', () => {
  it('has /mcp as its only resource', () => {
    expect(RESOURCES).toEqual({ mcp: '/mcp' });
  });
});

describe('grantSchema (spec §6.6)', () => {
  it('parses the spec example', () => {
    expect(grantSchema.parse(grant)).toEqual(grant);
  });

  it('parses a grant never refreshed', () => {
    const fresh = { ...grant, refresh: { current: hash } };
    expect(grantSchema.parse(fresh)).toEqual(fresh);
  });

  it.each([
    ['a short id', { id: 'abc' }],
    ['an id with a path', { id: '../../../etc/passwdxxxx' }],
    ['another resource', { resource: 'api' }],
    ['an unknown permission', { permission: 'admin' }],
    ['a hash not hex', { refresh: { current: 'z'.repeat(64) } }],
    ['an upper-case hash', { refresh: { current: 'A'.repeat(64) } }],
    ['a time that is no ISO time', { createdAt: 'yesterday' }],
  ])('refuses %s', (_name, change) => {
    expect(grantSchema.safeParse({ ...grant, ...change }).success).toBe(false);
  });
});
