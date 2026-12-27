import { appendFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { afterEach, describe, expect, it } from 'vitest';

import { SESSION_ID } from '../../test/hookInputs.js';
import { user } from '../../test/logRows.js';
import {
  type SendingSession,
  sendingSession,
} from '../../test/sendingSession.js';
import { A, B } from '../../test/sharingSession.js';
import { check, QUIETLY } from '../../test/sharingTexts.js';

let open: SendingSession | undefined;
afterEach(async () => {
  await open?.remove();
  open = undefined;
});

const ON = { sharing: 'on', level: 'session' } as const;
const OFF = { sharing: 'off', level: 'session' } as const;

describe('changing over', () => {
  /** A session that is saved at A, with "one" sent there; B wasn't told no. */
  const atA = async (): Promise<SendingSession> => {
    open = await sendingSession([A, B]);
    await open.start();
    await open.answer(A, { sharing: 'ask' });
    await open.answer(B, { sharing: 'ask' });
    await open.say('one');
    await open.choose(A, ON);
    await open.send(A);
    await open.send(B);
    expect(open.sent()).toEqual([['one']]);
    return open;
  };

  it('sends the other instance only what is said from then on', async () => {
    const it = await atA();
    await it.say('two');
    await it.choose(A, OFF);
    await it.choose(B, ON);
    await it.say('three');
    await it.send(A);
    await it.send(B);
    expect(it.sent()).toEqual([['three']]);
    expect(it.server.fetch.mock.lastCall?.[0]).toBe(`${B.publicUrl}/event`);
  });

  it("does so too when it is another instance's answer that gives it the session", async () => {
    const it = await atA();
    await it.answer(B, { sharing: 'on', level: 'project' });
    await it.send(B);
    await it.answer(A, { sharing: 'off', level: 'person' });
    await it.say('two');
    expect((await it.prompt())[1]).toContain(check(B, QUIETLY));
    await it.answer(B, { sharing: 'on', level: 'project' });
    await it.say('three');
    await it.send(B);
    expect(it.sent()).toEqual([['three']]);
  });

  it('keeps private what was said between a no and a yes that found the state busy', async () => {
    const it = await atA();
    const lock = join(it.jeevesDir, A.plugin, `${SESSION_ID}.lock`);
    await writeFile(lock, 'someone');
    await it.choose(A, OFF);
    await it.say('private');
    await it.choose(A, ON);
    // Still busy: nothing goes.
    await it.send(A);
    await rm(lock);
    await it.send(A);
    expect(it.sent()).toEqual([]);
    await it.say('two');
    await it.send(A);
    expect(it.sent()).toEqual([['two']]);
  });

  it('sends nothing where the state gets free between the two', async () => {
    const it = await atA();
    const lock = join(it.jeevesDir, A.plugin, `${SESSION_ID}.lock`);
    await writeFile(lock, 'someone');
    await it.choose(A, OFF);
    await it.say('private');
    await it.choose(A, ON);
    // Freed after the pause gave up, before the log is read.
    const freed = delay(1300).then(() => rm(lock));
    await it.send(A);
    await freed;
    await it.send(A);
    expect(it.sent()).toEqual([]);
  });

  it('gets a pass after such a yes where it had none', async () => {
    const it = (open = await sendingSession());
    await it.start();
    const lock = join(it.jeevesDir, A.plugin, `${SESSION_ID}.lock`);
    await writeFile(lock, 'someone');
    await it.answer(A, OFF);
    await it.say('private');
    await it.answer(A, ON);
    await rm(lock);
    await it.prompt();
    await it.answer(A, ON);
    await it.say('two');
    await it.send();
    expect(it.sent()).toEqual([['two']]);
  });

  it('takes a no even where an earlier one still finds the state busy', async () => {
    const it = await atA();
    const lock = join(it.jeevesDir, A.plugin, `${SESSION_ID}.lock`);
    await writeFile(lock, 'someone');
    await it.choose(A, OFF);
    await it.answer(A, { sharing: 'denied', level: null });
    await rm(lock);
    const file = await it.file();
    expect(file?.instances[A.plugin].answer?.sharing).toBe('denied');
  });

  it('leaves the state of the one that waits alone', async () => {
    const it = await atA();
    const state = await it.state(B);
    it.later(1000);
    await it.send(B);
    expect(await it.state(B)).toEqual(state);
  });

  it("goes on at the person's next message where there is a key", async () => {
    open = await sendingSession([A, B], {
      CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'true',
      CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/home/ann/work"]',
      CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1',
    });
    const it = open;
    await it.start();
    await it.answer(B, { sharing: 'on', level: 'project' });
    await it.answer(A, ON);
    await it.say('one');
    await it.send(B);
    await it.answer(A, { sharing: 'off', level: 'person' });
    await it.prompt();
    await it.say('two');
    await it.send(B);
    expect(it.sent()).toEqual([['two']]);
  });
});

describe('a session that begins as a copy of another', () => {
  it('sends only what is new in it', async () => {
    open = await sendingSession();
    const it = open;
    const row = (text: string, timestamp: string) =>
      `${JSON.stringify(user(text, { timestamp }))}\n`;
    await appendFile(it.log, row('private', '2026-12-14T00:00:00.000Z'));
    await it.start('fork');
    await it.answer(A, ON);
    await appendFile(it.log, row('new', '2026-12-16T00:00:00.000Z'));
    await it.send();
    expect(it.sent()).toEqual([['new']]);
  });
});
