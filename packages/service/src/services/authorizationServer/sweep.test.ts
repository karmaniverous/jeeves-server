// @vitest-environment node
/**
 * The grant sweep (spec 3.19 §5.4, Decision 143): it deletes idle-expired grants and grants whose insider is gone, logging why, leaves live grants (and those past a cut-off, which revocation ends), forgets expired access tokens, and runs at startup and every 24 hours while the authorization server is active, reporting a failure without stopping.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { waitFor } from '../../testing/waitFor.js';

const appendEvent = vi.hoisted(() => vi.fn());
vi.mock('../eventQueue.js', () => ({ appendEvent }));

const { activeFixture, GRANT_INSIDER, grantConfig, grantInsider } =
  await import('../../testing/authorizationServerFixture.js');
const { createGrant } = await import('./grants.js');
const { startAuthorizationServer, stopAuthorizationServer } =
  await import('./runtime.js');
const { scheduleGrantSweep, sweepGrants, SWEEP_INTERVAL_MS } =
  await import('./sweep.js');

const DAY = 86_400_000;
const T0 = Date.parse('2026-12-01T00:00:00.000Z');

let dir: string;
let grantDir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-'));
  grantDir = path.join(dir, 'grants');
  appendEvent.mockClear();
});

afterEach(() => {
  stopAuthorizationServer();
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

type Active = Awaited<ReturnType<typeof activeFixture>>;

const connect = (as: Active, insider: string, client: string, at: number) =>
  createGrant(
    as,
    {
      insider,
      clientId: `https://${client}.example/c.json`,
      clientName: client,
      resource: 'mcp',
      permission: 'read',
    },
    at,
  );

describe('sweepGrants', () => {
  it('deletes idle and orphaned grants, keeps the rest, and forgets expired tokens', async () => {
    const as = await activeFixture(grantDir);
    const now = T0 + 30 * DAY;
    const idle = await connect(as, GRANT_INSIDER, 'idle', T0);
    const live = await connect(as, GRANT_INSIDER, 'live', T0 + 1);
    const orphan = await connect(as, 'gone@example.com', 'orphan', now - DAY);
    const cutOff = await connect(as, GRANT_INSIDER, 'cut', now - DAY);
    const config = grantConfig(grantDir, {
      resolvedInsiders: [
        grantInsider({ sessionsValidFrom: new Date(now - 1).toISOString() }),
      ],
    });
    appendEvent.mockClear();

    expect(await sweepGrants(as, config, now)).toEqual({
      grants: 2,
      tokens: 2,
    });

    expect(
      as.store
        .list()
        .map((g) => g.id)
        .sort(),
    ).toEqual([live.grant.id, cutOff.grant.id].sort());
    expect(appendEvent.mock.calls.map(([e]) => e as unknown)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ grantId: idle.grant.id, reason: 'idle' }),
        expect.objectContaining({
          grantId: orphan.grant.id,
          reason: 'insiderRemoved',
          actor: 'gone@example.com',
        }),
      ]),
    );
    expect(appendEvent).toHaveBeenCalledTimes(2);
  });

  it('counts only the grants it deleted itself', async () => {
    const as = await activeFixture(grantDir);
    await connect(as, GRANT_INSIDER, 'idle', T0);
    // Another revocation took it first.
    vi.spyOn(as.store, 'remove').mockResolvedValueOnce(undefined);
    expect(
      (await sweepGrants(as, grantConfig(grantDir), T0 + 30 * DAY)).grants,
    ).toBe(0);
  });

  it('forgets only the access tokens that expired', async () => {
    const as = await activeFixture(grantDir);
    const { tokens } = await connect(as, GRANT_INSIDER, 'a', T0);
    const config = grantConfig(grantDir);
    expect(await sweepGrants(as, config, T0 + 3_599_999)).toEqual({
      grants: 0,
      tokens: 0,
    });
    expect(as.tokens.lookup(tokens.accessToken)).toBeDefined();
  });
});

describe('scheduleGrantSweep', () => {
  it('sweeps at once and every 24 hours while the server is active, until stopped', async () => {
    // Only the schedule and the clock are fake: file I/O and waits stay real.
    vi.useFakeTimers({
      now: T0 + 40 * DAY,
      toFake: ['setInterval', 'clearInterval', 'Date'],
    });
    const config = grantConfig(grantDir);
    const state = await startAuthorizationServer(config);
    if (!state) throw new Error('not started');
    const as = { ...state, settings: (await activeFixture(grantDir)).settings };
    await connect(as, GRANT_INSIDER, 'a', T0);
    const stop = scheduleGrantSweep(() => config, vi.fn());
    await waitFor(() => {
      expect(state.store.list()).toEqual([]);
    });
    await connect(as, GRANT_INSIDER, 'b', T0);
    await vi.advanceTimersByTimeAsync(SWEEP_INTERVAL_MS);
    await waitFor(() => {
      expect(state.store.list()).toEqual([]);
    });
    stop();
    await connect(as, GRANT_INSIDER, 'c', T0);
    await vi.advanceTimersByTimeAsync(SWEEP_INTERVAL_MS);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(state.store.list()).toHaveLength(1);
  });

  it('does nothing while the server is off', () => {
    const onError = vi.fn();
    const stop = scheduleGrantSweep(() => grantConfig(grantDir), onError);
    stop();
    expect(onError).not.toHaveBeenCalled();
  });

  it('reports a sweep that failed', async () => {
    const config = grantConfig(grantDir);
    const state = await startAuthorizationServer(config);
    if (!state) throw new Error('not started');
    vi.spyOn(state.store, 'list').mockImplementation(() => {
      throw new Error('disk on fire');
    });
    const onError = vi.fn();
    const stop = scheduleGrantSweep(() => config, onError);
    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(new Error('disk on fire'));
    });
    stop();
  });
});
