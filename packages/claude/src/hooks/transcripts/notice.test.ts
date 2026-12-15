import { mkdir, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { StateFile } from '../../contracts/stateFile.js';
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
import { describeStatus, NOTICE_WINDOW_MS } from './notice.js';

let plugin: TempPlugin | undefined;
afterEach(async () => {
  await plugin?.remove();
  plugin = undefined;
});

/** When the earlier sessions last changed their state. */
const EARLIER = '2026-12-14T00:00:00.000Z';

/** An earlier session's state with failures since the last notice. */
const failing = async (
  p: TempPlugin,
  id: string,
  failures: Partial<StateFile['failures']>,
  ageMs = 0,
): Promise<string> => {
  await mkdir(p.stateDir, { recursive: true });
  const file = join(p.stateDir, `${id}.json`);
  const state = newState(
    { sessionId: id, cwd: '/w', decideShare: () => true },
    EARLIER,
  );
  await writeFile(
    file,
    JSON.stringify({ ...state, failures: { ...state.failures, ...failures } }),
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
  it('is given once when a session has failed 3 times since the last, naming the latest cause', async () => {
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
    const text = await start(plugin);
    expect(text).toContain('the instance answered HTTP 401');
    expect(text).toContain(
      `\`mcp_key\` setting of the \`${INSTANCE.plugin}\` plugin`,
    );
    expect(await readState(a)).toMatchObject({
      failures: { count: 5, sinceNotice: 0 },
      updatedAt: EARLIER,
    });
    expect((await readState(b))?.failures.sinceNotice).toBe(0);
    expect(await start(plugin, {}, 'next-session')).not.toContain('failing');
  });

  it('names the network secret in a cloud session, past files it cannot read', async () => {
    plugin = await tempPlugin();
    await mkdir(plugin.stateDir, { recursive: true });
    await writeFile(join(plugin.stateDir, 'bad.json'), '{"v":9}');
    await writeFile(join(plugin.stateDir, 'a.lock'), '');
    await failing(plugin, 'a', { sinceNotice: 4, lastStatus: 'unmatched' });
    const text = await start(plugin, { CLAUDE_CODE_REMOTE: 'true' });
    expect(text).toContain(`network secret for \`${INSTANCE.publicHost}\``);
    expect(text).toContain('no transcript route took the chunks');
  });

  it.each([
    ['fewer than 3 failures', 2, 0],
    ['failures older than 7 days', 3, NOTICE_WINDOW_MS + 60_000],
  ])('is not given for %s', async (_, sinceNotice, age) => {
    plugin = await tempPlugin();
    await failing(plugin, 'a', { sinceNotice, lastStatus: 500 }, age);
    expect(await start(plugin)).not.toContain('failing');
  });
});

describe('describeStatus', () => {
  it.each([
    [503, 'the instance answered HTTP 503'],
    ['network', "the instance couldn't be reached"],
    ['invalid', "the instance's answer couldn't be read"],
    ['noKey', 'no `mcp_key` is set'],
    ['other', 'the sends failed'],
    [null, 'the sends failed'],
  ])('describes %j', (status, words) => {
    expect(describeStatus(status)).toBe(words);
  });
});
