/**
 * The bearer credential (Decisions 33, 38, 59, 71): which `Authorization` headers carry a bearer token, and which tokens resolve to an MCP-key identity (the insider, the login seed, the insider's scopes plus the fence).
 */

import { computeMcpKey } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import {
  INSIDER_EMAIL,
  INSIDER_SEED,
  MACHINE_SEED,
  makeRuntimeConfig,
  scopes,
} from '../testing/authFixture.js';
import { computeInsiderKey } from '../util/crypto.js';
import { bearerToken, resolveBearerIdentity } from './bearer.js';
import { mcpFence } from './mcpFence.js';

describe('bearerToken', () => {
  it.each([
    ['Bearer abc', 'abc'],
    ['bearer abc', 'abc'],
    ['BEARER   abc  ', 'abc'],
    ['Bearer', ''],
    ['Bearer   ', ''],
  ])('reads %j as %j', (header, token) => {
    expect(bearerToken(header)).toBe(token);
  });

  it.each([[undefined], [''], ['Basic abc'], ['Bearerabc'], [['Bearer a']]])(
    'finds no bearer credential in %j',
    (header) => {
      expect(bearerToken(header)).toBeUndefined();
    },
  );
});

describe('resolveBearerIdentity with an MCP key', () => {
  const resolveMcpKeyIdentity = (
    config: Parameters<typeof resolveBearerIdentity>[0],
    token: string,
  ) => resolveBearerIdentity(config, token, 'mcp');
  const MCP_SEED = 'alice-mcp-seed';
  const SCOPED = scopes(['/r/in/**']);
  const config = makeRuntimeConfig({
    extraInsiders: [
      {
        email: 'scoped@example.com',
        seed: 'scoped-login-seed',
        scopes: SCOPED,
        keyCreatedAt: null,
        mcpSeed: 'scoped-mcp-seed',
      },
      {
        email: 'noseed@example.com',
        seed: '',
        scopes: null,
        keyCreatedAt: null,
        mcpSeed: 'noseed-mcp-seed',
      },
    ],
  });
  config.resolvedInsiders[0].mcpSeed = MCP_SEED;

  it("resolves an unscoped insider's MCP key to a fenced identity signing with the login seed", () => {
    const identity = resolveMcpKeyIdentity(config, computeMcpKey(MCP_SEED));
    expect(identity).toEqual({
      kind: 'mcpKey',
      name: INSIDER_EMAIL,
      email: INSIDER_EMAIL,
      seed: INSIDER_SEED,
      scopes: mcpFence(config),
      resource: 'mcp',
      permission: 'destructive',
    });
    expect(identity?.scopes.length).toBeGreaterThan(0);
  });

  it("puts a scoped insider's scopes before the fence", () => {
    const identity = resolveMcpKeyIdentity(
      config,
      computeMcpKey('scoped-mcp-seed'),
    );
    expect(identity?.scopes).toEqual([SCOPED, ...mcpFence(config)]);
    expect(identity?.seed).toBe('scoped-login-seed');
  });

  it.each([
    ['an empty token', ''],
    ['an unknown token', '0'.repeat(64)],
    ['the MCP seed itself', MCP_SEED],
    ["the insider's insider key", computeInsiderKey(INSIDER_SEED)],
    ['a machine insider key', computeInsiderKey(MACHINE_SEED)],
    ['a machine seed', MACHINE_SEED],
    [
      'the MCP key of an insider without a login seed',
      computeMcpKey('noseed-mcp-seed'),
    ],
  ])('refuses %s', (_label, token) => {
    expect(resolveMcpKeyIdentity(config, token)).toBeUndefined();
  });
});
