import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { PASS } from '../../test/eventServer.js';
import { filled } from '../../test/filled.js';
import { SESSION_ID } from '../../test/hookInputs.js';
import { claude, text } from '../../test/logRows.js';
import {
  endText,
  inThread,
  namesIn,
  project,
  read,
  sendAll,
} from '../../test/outboxSession.js';
import type { SendingSession } from '../../test/sendingSession.js';
import { A } from '../../test/sharingSession.js';
import { OFF, ON, refusal, started } from '../../test/startedSession.js';
import type { HookEnv } from '../settings.js';
import { TEMPLATES } from '../text.js';
import { describeStatus } from './notice.js';

const CLOUD: HookEnv = { CLAUDE_CODE_REMOTE: 'true' };

/** What Claude is told: the files and, the first time, of the network. */
const told = (
  { text, files }: Awaited<ReturnType<typeof endText>>,
  status?: string | number,
): string =>
  [
    filled(TEMPLATES.sharingOutbox, {
      ...namesIn(text),
      files: files.map((file) => `- ${file}`).join('\n'),
    }),
    ...(status === undefined
      ? []
      : [
          filled(TEMPLATES.sharingFallback, {
            name: A.displayName,
            host: A.publicHost,
            status: describeStatus(status),
          }),
        ]),
  ].join('\n\n');

/** A session whose log lacks the recorded reply, which the hook would wait for. */
const session = async (env?: HookEnv): Promise<SendingSession> => {
  const it = await started(env);
  it.input({ last_assistant_message: undefined });
  return it;
};

/** A session whose network refuses the instance, saved by the person's yes. */
const refused = async (env = CLOUD): Promise<SendingSession> => {
  const it = await session(env);
  it.server.trade = refusal(403);
  await it.choose(A, ON);
  return it;
};

describe('where the hooks failed', () => {
  it('has Claude send at once where the network refuses the instance, and tells the person once', async () => {
    const it = await refused();
    const first = await endText(it);
    expect(first.text).toBe(told(first, 'blocked'));
    expect(await sendAll(it, first.files)).toEqual(['one']);
    await it.say('two');
    const next = await endText(it);
    expect(next.text).toBe(told(next));
    expect(await sendAll(it, next.files)).toEqual(['two']);
  });

  it('does so in a thread of a project', async () => {
    const it = await project();
    await it.prompt(inThread('one'));
    await it.choose(A, ON);
    const first = await endText(it);
    expect(first.text).toBe(told(first, 'blocked'));
    expect((await read(first.files[0])).messages[0].text).toBe(inThread('one'));
  });

  it('has Claude send after two failed sends in a row, on any computer, until one gets through', async () => {
    const it = await session();
    await it.choose(A, ON);
    it.server.answers = [{ status: 502 }];
    await it.send();
    expect((await endText(it)).text).toBeNull();
    await it.send();
    const { text, files } = await endText(it);
    expect(text).toContain(describeStatus(502));
    await sendAll(it, files);
    await it.say('two');
    it.server.answers = [{ status: 200, matched: 'claude-transcript' }];
    it.sent();
    await it.send();
    // Not what Claude had sent already.
    expect(it.sent()).toEqual([['two']]);
    await it.say('three');
    expect((await endText(it)).text).toBeNull();
    // Nor is the person told a second time in this conversation.
    it.server.answers = [{ status: 502 }];
    await it.send();
    await it.send();
    const again = await endText(it);
    expect(again.text).toBe(told(again));
  });

  it('goes on where a turn after has nothing for the hooks to send', async () => {
    const it = await session();
    await it.choose(A, ON);
    it.server.answers = [{ status: 502 }];
    await it.send();
    await it.send();
    await sendAll(it, (await endText(it)).files);
    const row = claude([{ type: 'tool_use', name: 'Bash', input: {} }]);
    appendFileSync(it.log, `${JSON.stringify(row)}\n`);
    await it.send();
    await it.say('two');
    expect(await sendAll(it, (await endText(it)).files)).toEqual(['two']);
  });

  it('starts counting anew once a part arrived', async () => {
    const it = await session();
    await it.choose(A, ON);
    it.server.answers = [{ status: 502 }];
    await it.send();
    await it.say('x'.repeat(1_000_000));
    // The first failed above; of these two, one arrives.
    it.server.answers = [
      { status: 502 },
      { status: 200, matched: 'claude-transcript' },
      { status: 502 },
    ];
    await it.send();
    expect((await it.state()).sending?.failing).toBe(1);
  });

  it('counts a ticket that the instance refuses', async () => {
    const it = await session(CLOUD);
    it.server.trade = { status: 401 };
    await it.choose(A, ON);
    expect((await endText(it)).text).toBeNull();
    await it.answer(A, ON);
    const { text, files } = await endText(it);
    expect(text).toBe(told({ text, files }, 401));
  });

  it('leaves it to the hooks again once the network lets them', async () => {
    const it = await refused();
    it.server.trade = { status: 200, pass: PASS };
    await it.send();
    expect(it.sent()).toEqual([['one']]);
    await it.say('two');
    expect((await endText(it)).text).toBeNull();
  });

  it('leaves it to the hooks as soon as a ticket is traded', async () => {
    const it = await refused();
    it.server.trade = { status: 200, pass: PASS };
    await it.prompt('two');
    expect((await endText(it)).text).toBeNull();
  });

  it('names the project the check was made with', async () => {
    const it = await refused();
    const tool_input = { session: SESSION_ID, project: 'github.com/a/b' };
    await it.answer(A, ON, { tool_input });
    const { files } = await endText(it);
    expect((await read(files[0])).project).toBe('github.com/a/b');
  });

  it("waits for the turn's last reply to be in the log", async () => {
    const it = await refused();
    it.input({ last_assistant_message: 'four' });
    const reply = claude([text('four')], {
      uuid: randomUUID(),
      timestamp: '2026-12-15T01:00:00.000Z',
    });
    setTimeout(() => {
      appendFileSync(it.log, `${JSON.stringify(reply)}\n`);
    }, 200);
    const { files } = await endText(it);
    expect(await sendAll(it, files)).toEqual(['one', 'four']);
  });

  it.each<[string, () => Promise<SendingSession>]>([
    ['while nothing failed', () => session(CLOUD)],
    [
      'where nobody is there',
      () => refused({ ...CLOUD, CLAUDE_CODE_SESSION_ATTENDED: '0' }),
    ],
    [
      'once the person said no',
      async () => {
        const it = await refused();
        await it.choose(A, OFF);
        return it;
      },
    ],
  ])('asks Claude for nothing %s', async (_, start) => {
    const it = await start();
    if ((await it.file())?.chosen === null) await it.choose(A, ON);
    expect((await endText(it)).text).toBeNull();
  });
});
