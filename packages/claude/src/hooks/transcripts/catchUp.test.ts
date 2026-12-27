import {
  mkdir,
  readdir,
  readFile,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { sessionSharing } from '../../contracts/fixtures/index.js';
import type { SessionSharing } from '../../contracts/sessionSharing.js';
import type { StateFile } from '../../contracts/stateFile.js';
import { type EventServer, eventServer } from '../../test/eventServer.js';
import { hookInputs, stdinOf } from '../../test/hookInputs.js';
import {
  hookRun,
  INSTANCE,
  T0,
  type TempPlugin,
  tempPlugin,
} from '../../test/hookPlugin.js';
import { said } from '../../test/transcriptHooks.js';
import { runHook } from '../run.js';
import type { HookEnv } from '../settings.js';
import { newState, readState } from '../state/store.js';
import { CATCH_UP_BUDGET_MS, IDLE_MS, NO_LOG_MS } from './catchUp.js';

let plugin: TempPlugin | undefined;
afterEach(async () => {
  await plugin?.remove();
  plugin = undefined;
});

const SHARING: HookEnv = {
  CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'true',
  CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/w"]',
  CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1',
};

/** What an earlier session left unsent. */
const OLD_LINE = `${said('old')}\n`;

/** Long enough ago that a session is idle. */
const OLD = new Date(Date.now() - IDLE_MS - 60_000);

/** An earlier session's state, with a log holding one unsent line. */
const earlier = async (
  p: TempPlugin,
  id: string,
  changes: Partial<StateFile> = {},
  { idle = true, log = true } = {},
): Promise<string> => {
  await mkdir(p.stateDir, { recursive: true });
  const logPath = join(p.home, `${id}.jsonl`);
  if (log) await writeFile(logPath, OLD_LINE);
  const file = join(p.stateDir, `${id}.json`);
  await writeFile(
    file,
    JSON.stringify({
      ...newState(
        { sessionId: id, cwd: '/w', decideShare: () => true },
        T0.toISOString(),
      ),
      updatedAt: (idle ? OLD : new Date()).toISOString(),
      logs: { main: { path: logPath, acked: 0 } },
      ...changes,
    }),
  );
  if (idle) await utimes(file, OLD, OLD);
  return file;
};

/** Runs the catch-up hook for the recorded session. */
const catchUp = (p: TempPlugin, server: EventServer, env: HookEnv = SHARING) =>
  runHook(
    'session-catch-up',
    hookRun(p, stdinOf(hookInputs.sessionStart), { env, fetch: server.fetch }),
  );

describe('session-catch-up', () => {
  it('sends what an idle or ended session left unsent', async () => {
    plugin = await tempPlugin();
    const server = eventServer();
    const idle = await earlier(plugin, 'idle');
    const ended = await earlier(
      plugin,
      'ended',
      { endedAt: T0.toISOString() },
      { idle: false },
    );
    expect(await catchUp(plugin, server)).toBeNull();
    expect(server.posts.map((post) => post.chunk.sessionId).sort()).toEqual([
      'ended',
      'idle',
    ]);
    expect((await readState(idle))?.logs.main.acked).toBe(OLD_LINE.length);
    expect((await readState(ended))?.logs.main.acked).toBe(OLD_LINE.length);
  });

  it('skips a session that may still be running, and its own', async () => {
    plugin = await tempPlugin();
    const server = eventServer();
    await earlier(plugin, 'running', {}, { idle: false });
    await earlier(plugin, hookInputs.sessionStart.session_id);
    await catchUp(plugin, server);
    expect(server.posts).toEqual([]);
  });

  it.each([
    ['sharing is off now', { CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1' }, {}],
    ['the session did not share', SHARING, { share: false }],
  ])('sends nothing when %s', async (_, env, changes) => {
    plugin = await tempPlugin();
    const server = eventServer();
    await earlier(plugin, 'a', changes);
    await catchUp(plugin, server, env);
    expect(server.posts).toEqual([]);
  });

  it("deletes the state of a session whose logs are gone, once it isn't running", async () => {
    plugin = await tempPlugin();
    const server = eventServer();
    const ancient = new Date(Date.now() - NO_LOG_MS).toISOString();
    await earlier(plugin, 'gone', {}, { log: false });
    await earlier(plugin, 'fresh', {}, { idle: false, log: false });
    await earlier(plugin, 'no-log', { logs: {} }, { log: false });
    await earlier(plugin, 'no-log-ended', { logs: {}, endedAt: ancient });
    await earlier(plugin, 'no-log-old', { logs: {}, updatedAt: ancient });
    await catchUp(plugin, server, {});
    expect((await readdir(plugin.stateDir)).sort()).toEqual([
      'fresh.json',
      'no-log.json',
    ]);
  });

  it("keeps a running session's state though it doesn't share and its file is old", async () => {
    plugin = await tempPlugin();
    const server = eventServer();
    const log = join(plugin.home, 'running.jsonl');
    await mkdir(plugin.home, { recursive: true });
    await writeFile(log, '{"a":1}\n');
    // A session that doesn't share, created by its first hook an hour ago.
    await runHook(
      'pre-tool-use',
      hookRun(
        plugin,
        stdinOf(hookInputs.preToolUseGrep, {
          session_id: 'running',
          transcript_path: log,
        }),
        {
          now: () => OLD,
        },
      ),
    );
    await utimes(join(plugin.stateDir, 'running.json'), OLD, OLD);
    await catchUp(plugin, server, {});
    expect(await readdir(plugin.stateDir)).toContain('running.json');
    // Its log recorded though it doesn't share, its state goes with the log.
    await rm(log);
    await catchUp(plugin, server, {});
    expect(await readdir(plugin.stateDir)).not.toContain('running.json');
  });

  it('sweeps files left by hooks that died, once they are old', async () => {
    plugin = await tempPlugin();
    const server = eventServer();
    await mkdir(plugin.stateDir, { recursive: true });
    const names = ['a.json.1.tmp', 'a.lock', 'a.lock.break', 'a.lock.2.stale'];
    for (const name of names) {
      const path = join(plugin.stateDir, name);
      await writeFile(path, '');
      await utimes(path, OLD, OLD);
    }
    await writeFile(join(plugin.stateDir, 'b.lock'), '');
    await writeFile(join(plugin.stateDir, 'notes.txt'), '');
    await catchUp(plugin, server);
    expect((await readdir(plugin.stateDir)).sort()).toEqual([
      'b.lock',
      'notes.txt',
    ]);
  });

  it("sends an earlier session's rest with its own pass, if it still has the session", async () => {
    plugin = await tempPlugin({ instance: { ...INSTANCE, sharing: true } });
    const server = eventServer();
    const sending = {
      pass: { pass: 'p', expiresAt: '2999-01-01T00:00:00.000Z' },
    };
    const sessions = join(plugin.home, '.claude', 'jeeves', 'sessions');
    await mkdir(sessions, { recursive: true });
    for (const [id, chosen] of [
      ['mine', INSTANCE.plugin],
      ['other', 'jeeves-other-org'],
      ['nobody', null],
    ] as const) {
      await earlier(plugin, id, { sending, share: false });
      await writeFile(
        join(sessions, `${id}.json`),
        JSON.stringify({ ...sessionSharing.valid.file, chosen }),
      );
    }
    // No shared file.
    await earlier(plugin, 'unknown', { sending, share: false });
    await catchUp(plugin, server, {});
    expect(
      server.posts.map(({ pass, chunk }) => [pass, chunk.sessionId]),
    ).toEqual([['p', 'mine']]);
    // What the answer says is noted for that session.
    await earlier(plugin, 'mine', { sending, share: false });
    server.answers = [{ status: 200, sharing: 'off' }];
    await catchUp(plugin, server, {});
    const file = JSON.parse(
      await readFile(join(sessions, 'mine.json'), 'utf8'),
    ) as SessionSharing;
    expect(file.chosen).toBeNull();
  });

  it("removes the plugin's own logs once they are old", async () => {
    plugin = await tempPlugin();
    await mkdir(plugin.stateDir, { recursive: true });
    for (const [name, age] of [
      ['old', NO_LOG_MS],
      ['recent', NO_LOG_MS - 60_000],
    ] as const) {
      const path = join(plugin.stateDir, `${name}.project.jsonl`);
      await writeFile(path, '');
      const at = new Date(Date.now() - age);
      await utimes(path, at, at);
    }
    await catchUp(plugin, eventServer());
    expect(await readdir(plugin.stateDir)).toEqual(['recent.project.jsonl']);
  });

  it('carries on past a state file it cannot read', async () => {
    plugin = await tempPlugin();
    const server = eventServer();
    await mkdir(plugin.stateDir, { recursive: true });
    await writeFile(join(plugin.stateDir, 'a-bad.json'), '{"v":9}');
    await earlier(plugin, 'b-good');
    await catchUp(plugin, server);
    expect(server.posts).toHaveLength(1);
  });

  it('stops sending at the first failed send, counting one failure', async () => {
    plugin = await tempPlugin();
    const server = eventServer();
    server.answers = [{ status: 503 }];
    const a = await earlier(plugin, 'a', {
      logs: {
        main: { path: join(plugin.home, 'a.jsonl'), acked: 0 },
        other: { path: join(plugin.home, 'a.jsonl'), acked: 0 },
      },
    });
    const b = await earlier(plugin, 'b');
    await catchUp(plugin, server);
    expect(server.posts.map((post) => post.chunk.sessionId)).toEqual(['a']);
    expect((await readState(a))?.failures.count).toBe(1);
    expect((await readState(b))?.failures.count).toBe(0);
  });

  it('carries on past a session whose chunk is too large, counting one failure', async () => {
    plugin = await tempPlugin();
    const server = eventServer();
    server.answers = [
      { status: 413 },
      { status: 413 },
      { status: 200, matched: 'claude-transcript' },
    ];
    const a = await earlier(plugin, 'a');
    const b = await earlier(plugin, 'b');
    const c = await earlier(plugin, 'c');
    await catchUp(plugin, server);
    expect(server.posts.map((post) => post.chunk.sessionId)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect((await readState(a))?.failures.count).toBe(1);
    expect((await readState(b))?.failures.count).toBe(0);
    expect((await readState(c))?.logs.main.acked).toBe(OLD_LINE.length);
  });

  it('starts no send past its budget', async () => {
    plugin = await tempPlugin();
    const server = eventServer();
    await earlier(plugin, 'a');
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now');
    clock
      .mockReturnValueOnce(start)
      .mockReturnValue(start + CATCH_UP_BUDGET_MS);
    try {
      await catchUp(plugin, server);
    } finally {
      clock.mockRestore();
    }
    expect(server.posts).toEqual([]);
  });

  it('does nothing without a state folder', async () => {
    plugin = await tempPlugin();
    expect(await catchUp(plugin, eventServer())).toBeNull();
  });
});
