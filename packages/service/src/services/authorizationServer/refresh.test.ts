// @vitest-environment node
/**
 * Starting, refreshing and ending grants (spec 3.19 §5.1, §5.2, §5.4; Decisions 130, 136, 141, 154): a new grant replaces the same connection's; a refresh rotates both tokens; the previous token within 30 seconds gets the same pair, or after a restart a fresh rotation; the previous token later is a replay that revokes the grant; an unknown token, or a grant idle, without its insider or past a cut-off, is `invalid_grant`; the level never changes; every event is logged without a token.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const appendEvent = vi.hoisted(() => vi.fn());
vi.mock('../eventQueue.js', () => ({ appendEvent }));

const { activeFixture, GRANT_INSIDER, grantConfig, grantInsider } =
  await import('../../testing/authorizationServerFixture.js');
const { createGrant, revokeGrant } = await import('./grants.js');
const { refreshGrant } = await import('./refresh.js');
const { createRecentRotations } = await import('./rotations.js');
const { tokenHash } = await import('./tokens.js');

type Active = Awaited<ReturnType<typeof activeFixture>>;

const T0 = Date.parse('2026-12-07T12:00:00.000Z');
const CLIENT = 'https://claude.ai/oauth/claude-client.json';

let dir: string;
let as: Active;
const config = () => grantConfig(as.settings.grantDir);

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refresh-'));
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

describe('refreshGrant', () => {
  it('rotates both tokens, keeping the presented one as the previous', async () => {
    const { grant, tokens } = await connect();
    const at = T0 + 60_000;
    const result = await refreshGrant(as, config(), tokens.refreshToken, at);
    if (!result.ok) throw new Error('refused');
    expect(result.tokens.refreshToken).not.toBe(tokens.refreshToken);
    expect(result.tokens.accessToken).not.toBe(tokens.accessToken);
    expect(as.store.get(grant.id)).toMatchObject({
      refresh: {
        current: tokenHash(result.tokens.refreshToken),
        previous: tokenHash(tokens.refreshToken),
        rotatedAt: new Date(at).toISOString(),
      },
      lastRefreshedAt: new Date(at).toISOString(),
      permission: 'write',
    });
    expect(as.tokens.lookup(result.tokens.accessToken)?.issuedAt).toBe(at);
  });

  it('answers the same pair to the previous token within 30 seconds', async () => {
    const { tokens } = await connect();
    const first = await refreshGrant(as, config(), tokens.refreshToken, T0);
    const retry = await refreshGrant(
      as,
      config(),
      tokens.refreshToken,
      T0 + 29_999,
    );
    expect(retry).toEqual(first);
  });

  it('rotates again when a restart lost the remembered pair inside the grace (Decision 154)', async () => {
    const { grant, tokens } = await connect();
    const first = await refreshGrant(as, config(), tokens.refreshToken, T0);
    if (!first.ok) throw new Error('refused');
    // A restart: the memory and the access tokens are gone.
    as = { ...as, rotations: createRecentRotations() };
    const again = await refreshGrant(
      as,
      config(),
      tokens.refreshToken,
      T0 + 10_000,
    );
    if (!again.ok) throw new Error('refused');
    expect(again.tokens.refreshToken).not.toBe(first.tokens.refreshToken);
    expect(as.store.get(grant.id)?.refresh).toEqual({
      current: tokenHash(again.tokens.refreshToken),
      previous: tokenHash(tokens.refreshToken),
      rotatedAt: new Date(T0 + 10_000).toISOString(),
    });
    // The pair issued before the restart is now neither current nor
    // previous: refused, and the grant stays (the accepted outcome).
    expect(
      await refreshGrant(as, config(), first.tokens.refreshToken, T0 + 11_000),
    ).toEqual({ ok: false, error: 'invalid_grant' });
    expect(as.store.get(grant.id)).toBeDefined();
  });

  it('revokes the grant when the previous token comes back after 30 seconds (a replay)', async () => {
    const { grant, tokens } = await connect();
    const first = await refreshGrant(as, config(), tokens.refreshToken, T0);
    if (!first.ok) throw new Error('refused');
    appendEvent.mockClear();
    expect(
      await refreshGrant(as, config(), tokens.refreshToken, T0 + 30_000),
    ).toEqual({ ok: false, error: 'invalid_grant' });
    expect(as.store.get(grant.id)).toBeUndefined();
    expect(as.tokens.lookup(first.tokens.accessToken)).toBeUndefined();
    expect(appendEvent.mock.calls.map(([e]) => e as unknown)).toEqual([
      {
        kind: 'grant_reused',
        actor: GRANT_INSIDER,
        grantId: grant.id,
        clientId: CLIENT,
      },
      {
        kind: 'grant_revoked',
        actor: GRANT_INSIDER,
        grantId: grant.id,
        clientId: CLIENT,
        reason: 'reused',
      },
    ]);
    // The newer token died with the grant.
    expect(
      await refreshGrant(as, config(), first.tokens.refreshToken, T0 + 31_000),
    ).toEqual({ ok: false, error: 'invalid_grant' });
  });

  it('gives two refreshes racing with the current token one rotation', async () => {
    const { grant, tokens } = await connect();
    const [a, b] = await Promise.all([
      refreshGrant(as, config(), tokens.refreshToken, T0),
      refreshGrant(as, config(), tokens.refreshToken, T0),
    ]);
    expect(a).toEqual(b);
    expect(as.store.get(grant.id)?.refresh.previous).toBe(
      tokenHash(tokens.refreshToken),
    );
  });

  it.each([
    ['an unknown token', () => 'not-a-token', T0],
    ['an access token', (t: { accessToken: string }) => t.accessToken, T0],
  ])('refuses %s', async (_name, pick, at) => {
    const { tokens } = await connect();
    expect(await refreshGrant(as, config(), pick(tokens), at)).toEqual({
      ok: false,
      error: 'invalid_grant',
    });
  });

  it('refuses a grant idle for grantIdleDays, without revoking it', async () => {
    const { grant, tokens } = await connect();
    const expiry = T0 + 30 * 86_400_000;
    expect(
      await refreshGrant(as, config(), tokens.refreshToken, expiry),
    ).toEqual({ ok: false, error: 'invalid_grant' });
    expect(as.store.get(grant.id)).toBeDefined();
    expect(
      (await refreshGrant(as, config(), tokens.refreshToken, expiry - 1)).ok,
    ).toBe(true);
  });

  it.each([
    [
      'its insider is gone',
      () => grantConfig(as.settings.grantDir, { resolvedInsiders: [] }),
    ],
    [
      'the server-wide cut-off is after its token',
      () =>
        grantConfig(as.settings.grantDir, {
          sessionsValidFrom: new Date(T0 + 1).toISOString(),
        }),
    ],
    [
      "the insider's cut-off is after its token",
      () =>
        grantConfig(as.settings.grantDir, {
          resolvedInsiders: [
            grantInsider({ sessionsValidFrom: new Date(T0 + 1).toISOString() }),
          ],
        }),
    ],
  ])('refuses a refresh when %s', async (_name, configNow) => {
    const { tokens } = await connect();
    expect(
      await refreshGrant(as, configNow(), tokens.refreshToken, T0 + 1000),
    ).toEqual({ ok: false, error: 'invalid_grant' });
  });

  it('refuses a token whose grant was revoked meanwhile', async () => {
    const { grant, tokens } = await connect();
    await revokeGrant(as, grant.id, 'insider', GRANT_INSIDER);
    expect(await refreshGrant(as, config(), tokens.refreshToken, T0)).toEqual({
      ok: false,
      error: 'invalid_grant',
    });
  });
});
