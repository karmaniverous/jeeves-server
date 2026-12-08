// @vitest-environment node
/**
 * Starting and ending grants (spec 3.19 §5.1, §5.4; Decisions 129, 136, 142): a new grant is stored with the hash of its refresh token and its first pair, replacing the same connection's (whose tokens end); revoking one deletes it and ends its tokens; each logs its event, never a token or hash.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const appendEvent = vi.hoisted(() => vi.fn());
vi.mock('../eventQueue.js', () => ({ appendEvent }));

const { activeFixture, GRANT_INSIDER } =
  await import('../../testing/authorizationServerFixture.js');
const { createGrant, revokeGrant } = await import('./grants.js');
const { tokenHash } = await import('./tokens.js');

type Active = Awaited<ReturnType<typeof activeFixture>>;

const T0 = Date.parse('2026-12-07T12:00:00.000Z');
const CLIENT = 'https://claude.ai/oauth/claude-client.json';

let dir: string;
let as: Active;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grants-'));
  as = await activeFixture(path.join(dir, 'grants'));
  appendEvent.mockClear();
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const connect = (permission: 'read' | 'write' | 'destructive' = 'write') =>
  createGrant(
    as,
    {
      insider: 'Ann@Example.com',
      clientId: CLIENT,
      clientName: 'Claude',
      resource: 'mcp',
      permission,
    },
    T0,
  );

/** The kinds of the events logged, in order. */
const kinds = () =>
  appendEvent.mock.calls.map(([e]) => (e as { kind: string }).kind);

describe('createGrant', () => {
  it('stores a grant with the hash of its refresh token and issues its first pair', async () => {
    const { grant, tokens } = await connect('read');
    expect(grant).toMatchObject({
      insider: GRANT_INSIDER,
      clientId: CLIENT,
      permission: 'read',
      refresh: { current: tokenHash(tokens.refreshToken) },
      createdAt: new Date(T0).toISOString(),
      lastRefreshedAt: new Date(T0).toISOString(),
    });
    expect(as.store.get(grant.id)).toEqual(grant);
    expect(tokens).toMatchObject({ expiresIn: 3600, permission: 'read' });
    expect(as.tokens.lookup(tokens.accessToken)).toMatchObject({
      grantId: grant.id,
      resource: 'mcp',
      permission: 'read',
      issuedAt: T0,
    });
    expect(appendEvent).toHaveBeenCalledExactlyOnceWith({
      kind: 'grant_issued',
      actor: GRANT_INSIDER,
      grantId: grant.id,
      clientId: CLIENT,
      resource: 'mcp',
      permission: 'read',
    });
  });

  it('replaces the same connection, ending its tokens (Decision 136)', async () => {
    const first = await connect();
    const second = await connect('destructive');
    expect(as.store.list()).toEqual([second.grant]);
    expect(as.tokens.lookup(first.tokens.accessToken)).toBeUndefined();
    expect(as.tokens.lookup(second.tokens.accessToken)).toBeDefined();
    expect(kinds()).toEqual(['grant_issued', 'grant_revoked', 'grant_issued']);
    expect(appendEvent.mock.calls[1]?.[0]).toEqual({
      kind: 'grant_revoked',
      actor: GRANT_INSIDER,
      grantId: first.grant.id,
      clientId: CLIENT,
      reason: 'replaced',
    });
  });

  it('never logs a token or a hash', async () => {
    const { tokens } = await connect();
    const logged = JSON.stringify(appendEvent.mock.calls);
    expect(logged).not.toContain(tokens.accessToken);
    expect(logged).not.toContain(tokens.refreshToken);
    expect(logged).not.toContain(tokenHash(tokens.refreshToken));
  });
});

describe('revokeGrant', () => {
  it('deletes the grant, ends its tokens and logs why', async () => {
    const { grant, tokens } = await connect();
    expect(await revokeGrant(as, grant.id, 'insider', GRANT_INSIDER)).toEqual(
      grant,
    );
    expect(as.store.get(grant.id)).toBeUndefined();
    expect(as.tokens.lookup(tokens.accessToken)).toBeUndefined();
    expect(appendEvent).toHaveBeenLastCalledWith({
      kind: 'grant_revoked',
      actor: GRANT_INSIDER,
      grantId: grant.id,
      clientId: CLIENT,
      reason: 'insider',
    });
  });

  it('does nothing for a grant already gone', async () => {
    expect(
      await revokeGrant(as, 'A'.repeat(22), 'insider', 'x'),
    ).toBeUndefined();
    expect(appendEvent).not.toHaveBeenCalled();
  });
});
