import { appendFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

import { afterEach, describe, expect, it } from 'vitest';

import { hookInputs } from '../../test/hookInputs.js';
import { claude, text, user } from '../../test/logRows.js';
import {
  type SendingSession,
  sendingSession,
} from '../../test/sendingSession.js';
import { A } from '../../test/sharingSession.js';

const ON = { sharing: 'on', level: 'session' } as const;
const OFF = { sharing: 'off', level: 'session' } as const;

let open: SendingSession | undefined;
afterEach(async () => {
  await open?.remove();
  open = undefined;
});

/** A session that is saved. */
const saved = async (): Promise<SendingSession> => {
  open = await sendingSession();
  await open.start();
  await open.answer(A, ON);
  return open;
};

/** The turn ends with this reply. */
const end = (it: SendingSession, reply: string | undefined) =>
  it.hook(A, 'stop', hookInputs.stop, { last_assistant_message: reply });

describe("the turn's last reply", () => {
  it.each<[string, object, string | undefined]>([
    ['the log holds it', claude([text('Done.')]), 'Done.\n'],
    ['the log holds its last part', claude([text('two')]), 'one\n\ntwo'],
    ['Claude Code names none', user('Hello.'), undefined],
  ])('is not waited for where %s', async (_, row, reply) => {
    const it = await saved();
    await appendFile(it.log, `${JSON.stringify(row)}\n`);
    const started = Date.now();
    await end(it, reply);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(it.server.posts).toHaveLength(1);
  });

  it.each<[string, object]>([
    ['the person said the same', user([text('Done.')])],
    ['Claude said something else', claude([text('First.')])],
    ['a row has an empty text', claude([text(''), { type: 'tool_use' }])],
  ])('is waited for where only %s', async (_, row) => {
    const it = await saved();
    await appendFile(it.log, `${JSON.stringify(row)}\n`);
    const sending = end(it, 'Done.');
    await sleep(400);
    expect(it.server.posts).toEqual([]);
    const reply = JSON.stringify(claude([text('Done.')]));
    await appendFile(it.log, `${reply}\n`);
    await sending;
    expect(it.server.posts.at(-1)?.chunk.lines.at(-1)).toBe(reply);
  });

  it('is given up after a while, and what is there is sent', async () => {
    const it = await saved();
    await it.say('one');
    await end(it, 'Never written.');
    expect(it.sent()).toEqual([['one']]);
  });

  it('is not waited for while nothing may be sent', async () => {
    const it = await saved();
    await it.say('one');
    await it.choose(A, OFF);
    const started = Date.now();
    await end(it, 'Never written.');
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('while the hook waits for the reply', () => {
  it('a no of the person holds', async () => {
    const it = await saved();
    await it.say('one');
    const sending = end(it, 'Never written.');
    await sleep(300);
    await it.choose(A, OFF);
    await sending;
    expect(it.sent().flat()).toEqual([]);
  });

  it('what is said between a no and a yes is not sent', async () => {
    const it = await saved();
    await it.say('one');
    const sending = end(it, 'Never written.');
    await sleep(300);
    await it.choose(A, OFF);
    await it.say('private');
    await it.choose(A, ON);
    await it.say('public');
    await sending;
    expect(it.sent().flat()).toContain('public');
    expect(JSON.stringify(it.server.posts)).not.toContain('private');
  });

  it('what another send has sent is not sent again', async () => {
    const it = await saved();
    await it.say('one');
    const sending = end(it, 'Never written.');
    await sleep(300);
    await it.send(A, 'session-end');
    await sending;
    expect(it.sent()).toEqual([['one']]);
  });
});
