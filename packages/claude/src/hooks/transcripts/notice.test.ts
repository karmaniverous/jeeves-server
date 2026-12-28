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
import { describeStatus, NOTICE_WINDOW_MS } from './notice.js';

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
  it('leaves out a session that Claude sent instead, whose person knows', async () => {
    plugin = await tempPlugin();
    const failures = { sinceNotice: 3, lastStatus: 'blocked' };
    await failing(plugin, 'a', failures, 0, { networkTold: true });
    expect(await start(plugin)).not.toContain(describeStatus('blocked'));
    await failing(plugin, 'b', failures);
    expect(await start(plugin, {}, 'new')).toContain(describeStatus('blocked'));
  });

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
  });

  it('names the network secret in a cloud session, past files it cannot read', async () => {
    plugin = await tempPlugin();
    await mkdir(plugin.stateDir, { recursive: true });
    await writeFile(join(plugin.stateDir, 'bad.json'), '{"v":9}');
    await writeFile(join(plugin.stateDir, 'a.lock'), '');
    await failing(plugin, 'a', { sinceNotice: 4, lastStatus: 'unmatched' });
    const text = await start(plugin, {
      CLAUDE_CODE_REMOTE: 'true',
      JEEVES_SHARE_TRANSCRIPTS: 'true',
    });
    expect(text).toBe(
      grounded(
        [
          filled(TEMPLATES.failureCloud, {
            name: INSTANCE.displayName,
            host: INSTANCE.publicHost,
            status: describeStatus('unmatched'),
          }),
        ],
        { search: `\`server_search\` on ${INSTANCE.displayName}` },
      ),
    );
  });

  it('names no setting where the session sends with a pass', async () => {
    plugin = await tempPlugin();
    await failing(plugin, 'a', { sinceNotice: 3, lastStatus: 500 });
    expect(await start(plugin)).toBe(
      grounded([
        filled(TEMPLATES.failurePass, {
          name: INSTANCE.displayName,
          status: describeStatus(500),
        }),
      ]),
    );
  });

  it.each([
    ['fewer than 3 failures', 2, 0],
    ['failures older than 7 days', 3, NOTICE_WINDOW_MS + 60_000],
  ])('is not given for %s', async (_, sinceNotice, age) => {
    plugin = await tempPlugin();
    await failing(plugin, 'a', { sinceNotice, lastStatus: 500 }, age);
    expect(await start(plugin)).toBe(grounded());
  });
});

describe('describeStatus', () => {
  it('gives the HTTP status of an answer', () => {
    expect(describeStatus(503)).toContain('503');
  });

  it('describes each other cause differently, and an unknown one as none', () => {
    const words = ['network', 'unmatched', 'invalid', 'noKey', null].map(
      describeStatus,
    );
    expect(new Set(words).size).toBe(words.length);
    expect(words).not.toContain('');
    expect(describeStatus('noKey')).toContain('`mcp_key`');
    expect(describeStatus('other')).toBe(describeStatus(null));
  });
});
