import { mkdir, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { StateFile } from '../../contracts/stateFile.js';
import { type EventServer, eventServer } from '../../test/eventServer.js';
import { hookInputs, stdinOf } from '../../test/hookInputs.js';
import {
  hookRun,
  T0,
  type TempPlugin,
  tempPlugin,
} from '../../test/hookPlugin.js';
import { said } from '../../test/transcriptHooks.js';
import { runHook } from '../run.js';
import type { HookEnv } from '../settings.js';
import { newState, readState } from '../state/store.js';
import { IDLE_MS } from './catchUp.js';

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
  it(
    'sends what an idle or ended session left unsent',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'What an earlier session left unsent when its computer was shut off is never sent.',
      },
    },
    async () => {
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
    },
  );
});
