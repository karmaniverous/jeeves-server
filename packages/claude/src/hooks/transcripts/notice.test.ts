import { mkdir, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { StateFile } from '../../contracts/stateFile.js';
import { filled } from '../../test/filled.js';
import { grounded } from '../../test/grounding.js';
import { hookInputs, stdinOf } from '../../test/hookInputs.js';
import {
  hookRun,
  INSTANCE,
  type TempPlugin,
  tempPlugin,
} from '../../test/hookPlugin.js';
import { runHook } from '../run.js';
import type { HookEnv } from '../settings.js';
import { newState, readState } from '../state/store.js';
import { TEMPLATES } from '../text.js';
import { describeStatus } from './notice.js';

let plugin: TempPlugin | undefined;
afterEach(async () => {
  await plugin?.remove();
  plugin = undefined;
});

/** When the earlier sessions last changed their state. */
const EARLIER = '2026-12-14T00:00:00.000Z';

/** Sending is set up here, with a key. */
const ON: HookEnv = { CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'true' };

/** An earlier session's state with failures since the last notice. */
const failing = async (
  p: TempPlugin,
  id: string,
  failures: Partial<StateFile['failures']>,
  ageMs = 0,
  sending?: StateFile['sending'],
): Promise<string> => {
  await mkdir(p.stateDir, { recursive: true });
  const file = join(p.stateDir, `${id}.json`);
  const state = newState(
    { sessionId: id, cwd: '/w', decideShare: () => true },
    EARLIER,
  );
  await writeFile(
    file,
    JSON.stringify({
      ...state,
      failures: { ...state.failures, ...failures },
      sending,
    }),
  );
  const at = new Date(Date.now() - ageMs);
  await utimes(file, at, at);
  return file;
};

/** The `SessionStart` context of the recorded session. */
const start = async (p: TempPlugin, env: HookEnv = {}, id?: string) => {
  const output = await runHook(
    'session-start',
    hookRun(
      p,
      stdinOf(
        hookInputs.sessionStart,
        id === undefined ? {} : { session_id: id },
      ),
      { env },
    ),
  );
  return output?.hookSpecificOutput?.additionalContext ?? '';
};

describe('the failure notice', () => {
  it(
    'is given once when a session has failed 3 times since the last, naming the latest cause',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'Conversations stop being saved and the person is never told.',
      },
    },
    async () => {
      plugin = await tempPlugin();
      const a = await failing(plugin, 'a', {
        count: 5,
        sinceNotice: 3,
        lastAt: '2026-12-15T00:00:00.000Z',
        lastStatus: 'network',
      });
      const b = await failing(plugin, 'b', {
        count: 1,
        sinceNotice: 1,
        lastAt: '2026-12-15T00:30:00.000Z',
        lastStatus: 401,
      });
      await failing(plugin, 'c', {
        sinceNotice: 1,
        lastAt: null,
        lastStatus: 500,
      });
      expect(await start(plugin, ON)).toBe(
        grounded([
          filled(TEMPLATES.failureLocal, {
            name: INSTANCE.displayName,
            plugin: INSTANCE.plugin,
            status: describeStatus(401),
          }),
        ]),
      );
      expect(await readState(a)).toMatchObject({
        failures: { count: 5, sinceNotice: 0 },
        updatedAt: EARLIER,
      });
      expect((await readState(b))?.failures.sinceNotice).toBe(0);
      expect(await start(plugin, ON, 'next-session')).toBe(
        grounded([], { thread: 'next-session' }),
      );
    },
  );
});
