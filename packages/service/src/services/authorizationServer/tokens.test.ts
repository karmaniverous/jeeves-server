/**
 * Opaque tokens and the access-token table (Decisions 129, 130): 32 random bytes in base64url, kept only as SHA-256, looked up by hash, expiring, forgotten with their grant and swept once expired.
 */

import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  createAccessTokenTable,
  newGrantId,
  newOpaqueToken,
  tokenHash,
} from './tokens.js';

const grant = (id: string) =>
  ({ id, resource: 'mcp', permission: 'write' }) as const;

describe('tokens', () => {
  it('are 32 random bytes in base64url, never the same twice', () => {
    const a = newOpaqueToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(a, 'base64url')).toHaveLength(32);
    expect(newOpaqueToken()).not.toBe(a);
  });

  it('make grant ids of 16 random bytes', () => {
    const id = newGrantId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(Buffer.from(id, 'base64url')).toHaveLength(16);
  });

  it('are kept as their SHA-256 in hex', () => {
    expect(tokenHash('abc')).toBe(
      createHash('sha256').update('abc').digest('hex'),
    );
  });
});

describe('createAccessTokenTable', () => {
  it('finds an issued token by its hash, with its grant, resource, level and lifetime', () => {
    const table = createAccessTokenTable();
    const token = table.issue(grant('g1'), 3600, 1000);
    expect(table.lookup(token)).toEqual({
      grantId: 'g1',
      resource: 'mcp',
      permission: 'write',
      issuedAt: 1000,
      expiresAt: 1000 + 3_600_000,
    });
    expect(table.size).toBe(1);
  });

  it('finds nothing for an unknown token, its hash, or one changed by a character', () => {
    const table = createAccessTokenTable();
    const token = table.issue(grant('g1'), 60, 0);
    expect(table.lookup('nope')).toBeUndefined();
    expect(table.lookup(tokenHash(token))).toBeUndefined();
    expect(
      table.lookup(`${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`),
    ).toBeUndefined();
  });

  it("forgets every token of a grant, and only that grant's", () => {
    const table = createAccessTokenTable();
    const a1 = table.issue(grant('a'), 60, 0);
    const a2 = table.issue(grant('a'), 60, 0);
    const b = table.issue(grant('b'), 60, 0);
    table.dropGrant('a');
    expect([a1, a2, b].map((t) => table.lookup(t)?.grantId)).toEqual([
      undefined,
      undefined,
      'b',
    ]);
  });

  it('sweeps the tokens expired by now, the boundary included', () => {
    const table = createAccessTokenTable();
    const early = table.issue(grant('a'), 60, 0);
    const late = table.issue(grant('a'), 120, 0);
    expect(table.sweepExpired(59_999)).toBe(0);
    expect(table.sweepExpired(60_000)).toBe(1);
    expect(table.lookup(early)).toBeUndefined();
    expect(table.lookup(late)).toBeDefined();
    expect(table.size).toBe(1);
  });
});
