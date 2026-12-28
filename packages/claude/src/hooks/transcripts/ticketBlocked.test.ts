import { describe, expect, it } from 'vitest';

import { PASS } from '../../test/eventServer.js';
import { filled } from '../../test/filled.js';
import { AGENT_ID, SESSION_ID } from '../../test/hookInputs.js';
import type { SendingSession } from '../../test/sendingSession.js';
import { A, B, type Instance } from '../../test/sharingSession.js';
import { OFF, ON, refusal, started } from '../../test/startedSession.js';
import type { HookEnv } from '../settings.js';
import { TEMPLATES } from '../text.js';

const CLOUD: HookEnv = { CLAUDE_CODE_REMOTE: 'true' };

/** What Claude reports of it. */
const BLOCKED = { session: SESSION_ID, blocked: true };

/** The instance's name in the texts. */
const names = { name: A.displayName, host: A.publicHost };

describe('a network that refuses the instance', () => {
  it('has Claude report it once a session, and help where it is told to', async () => {
    const it = await started(CLOUD);
    it.server.trade = refusal(403);
    const report = await it.answer(A, ON);
    expect(report).toContain(names.host);
    expect(report).toContain('`blocked`');
    expect(await it.prompt()).toEqual([null]);
    expect(
      await it.answer(A, { ...ON, tell: true }, { tool_input: BLOCKED }),
    ).toBe(filled(TEMPLATES.sharingBlockedHelp, names));
    expect(await it.answer(A, ON, { tool_input: BLOCKED })).toBeNull();
    // The network was opened within the ticket's ten minutes.
    it.server.trade = { status: 200, pass: PASS };
    await it.send();
    expect(it.sent()).toEqual([['one']]);
    expect((await it.state()).sending?.blocked).toBeUndefined();
  });

  it('brings the help to whoever chose to save it here, though told before', async () => {
    const it = await started(CLOUD);
    it.server.trade = refusal(403);
    await it.choose(A, ON);
    expect(await it.answer(A, ON, { tool_input: BLOCKED })).toBe(
      filled(TEMPLATES.sharingBlockedHelp, names),
    );
  });

  it.each<[string, Instance[], (it: SendingSession) => Promise<unknown>]>([
    ['not to save it', [A], (it) => it.choose(A, OFF)],
    [
      'another instance',
      [A, B],
      async (it) => {
        await it.choose(A, OFF);
        await it.choose(B, ON);
      },
    ],
  ])('brings no help to whoever chose %s', async (_, instances, choose) => {
    const it = await started(CLOUD, instances);
    it.server.trade = refusal(403);
    await choose(it);
    expect(await it.answer(A, OFF, { tool_input: BLOCKED })).toBeNull();
  });

  it("is reported at the person's next message when the trade came later", async () => {
    const it = await started(CLOUD);
    it.server.trade = new TypeError('fetch failed');
    await it.answer(A, ON);
    it.server.trade = refusal(403);
    await it.send();
    expect(await it.prompt()).toEqual([
      expect.stringContaining('`blocked`') as string,
    ]);
  });

  it.each<[string, HookEnv, number]>([
    ["on the person's own computer", {}, 403],
    [
      'where nobody is there',
      { ...CLOUD, CLAUDE_CODE_SESSION_ATTENDED: '0' },
      403,
    ],
    ['when the proxy only failed', CLOUD, 502],
  ])('is not reported %s', async (_, env, status) => {
    const it = await started(env);
    it.server.trade = refusal(status);
    expect(await it.answer(A, ON)).toBeNull();
    expect(await it.prompt()).toEqual([null]);
  });

  it('is not reported to a subagent, but after it', async () => {
    const it = await started(CLOUD);
    it.server.trade = refusal(403);
    expect(await it.answer(A, ON, { agent_id: AGENT_ID })).toBeNull();
    expect(await it.prompt()).toEqual([
      expect.stringContaining('`blocked`') as string,
    ]);
    expect(
      await it.answer(
        A,
        { ...ON, tell: true },
        { agent_id: AGENT_ID, tool_input: BLOCKED },
      ),
    ).toBeNull();
  });
});
