import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { StateFile } from '../../contracts/stateFile.js';
import { eventServer, hangingFetch } from '../../test/eventServer.js';
import { said } from '../../test/transcriptHooks.js';
import type { HookFetch } from '../context.js';
import { statePaths } from '../state/paths.js';
import { newState, readState, updateState } from '../state/store.js';
import { type ShipJob, shipLog } from './ship.js';
import { withLogPath, withShipResult } from './shipState.js';

const NOW = '2026-12-15T01:00:00.000Z';
const share = newState(
  { sessionId: 's1', cwd: '/w', decideShare: () => true },
  NOW,
);
const withLog = (acked: number): StateFile => ({
  ...share,
  logs: { main: { path: '/log', acked } },
});

describe('withLogPath', () => {
  it('records a new path, keeping acked, and leaves a known one', () => {
    expect(withLogPath(share, '/log')?.logs).toEqual({
      main: { path: '/log', acked: 0 },
    });
    expect(withLogPath(withLog(7), '/LOG')?.logs.main).toEqual({
      path: '/LOG',
      acked: 7,
    });
    expect(withLogPath(withLog(7), '/log')).toBeNull();
    expect(withLogPath(share, undefined)).toBeNull();
    expect(withLogPath(share, '')).toBeNull();
  });
});

describe('withShipResult', () => {
  it('moves acked forward only', () => {
    expect(withShipResult(withLog(5), { acked: 9 }, NOW).logs.main.acked).toBe(
      9,
    );
    expect(withShipResult(withLog(9), { acked: 5 }, NOW).logs.main.acked).toBe(
      9,
    );
    expect(withShipResult(share, { acked: 5 }, NOW)).toEqual(share);
  });

  it('counts a failure', () => {
    expect(
      withShipResult(withLog(5), { acked: 5, failure: 503 }, NOW).failures,
    ).toEqual({ count: 1, sinceNotice: 1, lastAt: NOW, lastStatus: 503 });
  });
});

describe('shipLog', () => {
  let dir: string;
  let job: ShipJob;
  const server = eventServer();
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'jeeves-ship-'));
    server.posts.length = 0;
    server.answers = [{ status: 200, matched: 'claude-transcript' }];
    await writeFile(join(dir, 'log.jsonl'), `${said('1')}\n`);
    job = {
      paths: statePaths(join(dir, 'state'), 's1'),
      session: { sessionId: 's1', cwd: '/w', decideShare: () => true },
      path: join(dir, 'log.jsonl'),
      participant: null,
      client: { name: 'jeeves-example-com', version: '1' },
      target: { publicUrl: 'https://j.example', fetch: server.fetch },
      permit: () =>
        Promise.resolve({
          kind: 'send',
          credential: { via: 'local', key: 'k' },
        }),
      others: () => Promise.resolve([]),
      now: () => NOW,
    };
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('sends nothing past its deadline, and reads or writes no state', async () => {
    expect(await shipLog({ ...job, deadline: Date.now() - 1 })).toBeNull();
    expect(server.posts).toEqual([]);
    expect(await readState(job.paths.file)).toBeNull();
  });

  it("does nothing while it can't take the lock", async () => {
    await mkdir(join(dir, 'state'), { recursive: true });
    await writeFile(job.paths.lock, 'someone');
    expect(
      await Promise.race([
        shipLog(job),
        new Promise((resolve) => setTimeout(resolve, 3000, 'slow')),
      ]),
    ).toBeNull();
    expect(server.posts).toEqual([]);
  });

  it('waits for a busy lock no longer than its deadline', async () => {
    await mkdir(join(dir, 'state'), { recursive: true });
    await writeFile(job.paths.lock, 'someone');
    const start = Date.now();
    expect(await shipLog({ ...job, deadline: start + 100 })).toBeNull();
    expect(Date.now() - start).toBeLessThan(500);
  });

  it('acknowledges but counts no failure when told not to', async () => {
    server.answers = [
      { status: 200, matched: 'claude-transcript' },
      { status: 413 },
    ];
    // One chunk a line, so the first is acknowledged before the second fails.
    const long = `${said('x'.repeat(600 * 1024))}\n`;
    await writeFile(join(dir, 'log.jsonl'), long + long);
    expect(await shipLog({ ...job, countFailure: false })).toEqual({
      arrived: true,
      acked: long.length,
      failure: 413,
    });
    const state = await readState(job.paths.file);
    expect(state?.logs.main.acked).toBe(long.length);
    expect(state?.failures.count).toBe(0);
  });

  it('does nothing for a log the state does not know', async () => {
    expect(await shipLog({ ...job, path: undefined })).toBeNull();
    expect(server.posts).toEqual([]);
  });

  it("waits no longer than its deadline, and a send it cuts off isn't a failure", async () => {
    const hanging = hangingFetch();
    const start = Date.now();
    expect(
      await shipLog({
        ...job,
        target: { ...job.target, fetch: hanging },
        deadline: start + 100,
      }),
    ).toBeNull();
    expect(Date.now() - start).toBeLessThan(2000);
    expect((await readState(job.paths.file))?.failures.count).toBe(0);
  });

  it("counts a send the deadline's timeout cut off as cut off, even when the clock lags the timer", async () => {
    const hanging = hangingFetch();
    // The wall clock never reaches the deadline; only the timer ends the send.
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      expect(
        await shipLog({
          ...job,
          target: { ...job.target, fetch: hanging },
          deadline: now + 50,
        }),
      ).toBeNull();
    } finally {
      vi.restoreAllMocks();
    }
    expect((await readState(job.paths.file))?.failures.count).toBe(0);
  });

  it('counts a send cut off when its own timeout and the deadline fall together', async () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      expect(
        await shipLog({
          ...job,
          target: { ...job.target, fetch: hangingFetch(), timeoutMs: 20 },
          deadline: now + 20,
        }),
      ).toBeNull();
    } finally {
      vi.restoreAllMocks();
    }
    expect((await readState(job.paths.file))?.failures.count).toBe(0);
  });

  it('counts its own timeout as a failure when the deadline is further off', async () => {
    const hanging = hangingFetch();
    expect(
      await shipLog({
        ...job,
        target: { ...job.target, fetch: hanging, timeoutMs: 20 },
        deadline: Date.now() + 60_000,
      }),
    ).toEqual({ acked: 0, failure: 'network' });
    expect((await readState(job.paths.file))?.failures.count).toBe(1);
  });

  it.each([
    ['paused', { paused: true }, []],
    ['had it go on', {}, [[said('two')]]],
  ])(
    'leaves out what another hook passed over that %s meanwhile',
    async (_, sending, sent) => {
      const log = join(dir, 'log.jsonl');
      const one = `${said('one')}\n`;
      await writeFile(log, `${one}${said('two')}\n`);
      const { permit } = job;
      await shipLog({
        ...job,
        permit: async (...args) => {
          const permitted = await permit(...args);
          await updateState(
            job.paths,
            job.session,
            (now) => ({
              ...now,
              logs: { main: { path: log, acked: one.length } },
              sending,
            }),
            job.now(),
          );
          return permitted;
        },
      });
      expect(server.posts.map(({ chunk }) => chunk.lines)).toEqual(sent);
    },
  );

  it('starts no part of a long line past its deadline', async () => {
    await writeFile(join(dir, 'log.jsonl'), `${said('x'.repeat(2_000_000))}\n`);
    const deadline = Date.now() + 60_000;
    // The first part's send takes until the deadline.
    const slow = vi.fn<HookFetch>((url, init) => {
      vi.spyOn(Date, 'now').mockReturnValue(deadline);
      return server.fetch(url, init);
    });
    try {
      expect(
        await shipLog({
          ...job,
          target: { ...job.target, fetch: slow },
          deadline,
        }),
      ).toMatchObject({ acked: 0, part: { sent: 1 } });
    } finally {
      vi.restoreAllMocks();
    }
    expect(server.posts).toHaveLength(1);
    expect(server.posts[0].chunk.part?.of).toBeGreaterThan(1);
  });

  it('goes on with a line after a failure, but starts one that took its place', async () => {
    const parts = (): (number | undefined)[] =>
      server.posts.map(({ chunk }) => chunk.part?.index);
    const cut = async (
      letter: string,
      changes: Partial<ShipJob> = {},
      before = '',
    ): Promise<void> => {
      await writeFile(
        join(dir, 'log.jsonl'),
        `${before}${said(letter.repeat(2_000_000))}\n`,
      );
      server.answers = [...server.posts, {}].map(() => ({
        status: 200,
        matched: 'claude-transcript',
      }));
      server.answers.push({ status: 500 });
      await shipLog({ ...job, ...changes });
    };
    await cut('x');
    // `SessionEnd` goes on with it too.
    await cut('x', { final: true });
    await cut('y');
    // The same text, but elsewhere in the log.
    await cut('y', {}, '{}\n');
    expect(parts()).toEqual([0, 1, 1, 2, 0, 1, 0, 1]);
  });

  it('counts a failure the instance gave, even at the deadline', async () => {
    const deadline = Date.now() + 60_000;
    server.answers = [{ status: 503 }];
    const late = vi.fn<HookFetch>((url, init) => {
      vi.spyOn(Date, 'now').mockReturnValue(deadline);
      return server.fetch(url, init);
    });
    try {
      expect(
        await shipLog({
          ...job,
          target: { ...job.target, fetch: late },
          deadline,
        }),
      ).toEqual({ acked: 0, failure: 503 });
    } finally {
      vi.restoreAllMocks();
    }
  });
});
