import { appendFile, rm, truncate, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { PASS } from '../../test/eventServer.js';
import { SESSION_ID } from '../../test/hookInputs.js';
import {
  type SendingSession,
  sendingSession,
} from '../../test/sendingSession.js';
import { A } from '../../test/sharingSession.js';

let open: SendingSession | undefined;
afterEach(async () => {
  await open?.remove();
  open = undefined;
});

const ON = { sharing: 'on', level: 'session' } as const;
const OFF = { sharing: 'off', level: 'session' } as const;

const DAY = 24 * 60 * 60 * 1000;

/** A session that is saved, with "one" sent. */
const saved = async (): Promise<SendingSession> => {
  open = await sendingSession();
  await open.start();
  await open.answer(A, ON);
  await open.say('one');
  await open.send();
  expect(open.sent()).toEqual([['one']]);
  return open;
};

describe('while sharing is off', () => {
  it('only the setting is asked for, and what was said is never sent', async () => {
    const it = await saved();
    await it.choose(A, OFF);
    await it.say('private');
    it.server.answers = [{ status: 200, sharing: 'off' }];
    await it.send();
    expect(it.server.posts.at(-1)).toMatchObject({
      pass: 'pass-1',
      chunk: { lines: [], final: false },
    });
    // Turned on again by the person, here.
    await it.choose(A, ON);
    await it.say('public');
    it.server.answers = [
      { status: 200, matched: 'claude-transcript', sharing: 'on' },
    ];
    it.sent();
    await it.send();
    expect(it.sent()).toEqual([['public']]);
  });

  it('a change made elsewhere is heard, and the log goes on from there', async () => {
    const it = await saved();
    it.server.answers = [{ status: 200, sharing: 'off' }];
    await it.say('refused');
    await it.send();
    expect(it.sent()).toEqual([['refused']]);
    expect(await it.file()).toMatchObject({
      chosen: null,
      instances: {
        [A.plugin]: { answer: { sharing: 'off', level: 'session' } },
      },
    });
    expect((await it.state()).failures.count).toBe(0);
    await it.say('private');
    // A line that is still being written isn't skipped.
    await appendFile(it.log, '{"type":"user",');
    it.server.answers = [
      { status: 200, matched: 'claude-transcript', sharing: 'on' },
    ];
    await it.send();
    expect(it.sent()).toEqual([[]]);
    expect((await it.file())?.chosen).toBe(A.plugin);
    await appendFile(it.log, '"message":{"content":"half"}}\n');
    await it.say('public');
    await it.send();
    expect(it.sent()).toEqual([['half', 'public']]);
  });

  it.each(['pre-compact', 'stop'])('the %s hook asks', async (event) => {
    const it = await saved();
    await it.choose(A, OFF);
    await it.send(A, event);
    expect(it.sent()).toEqual([[]]);
  });

  it('nothing is asked as the session ends, nor without a pass', async () => {
    const it = await saved();
    await it.choose(A, OFF);
    await it.send(A, 'session-end');
    expect(it.sent()).toEqual([]);
    it.later(8 * DAY);
    await it.send();
    expect(it.sent()).toEqual([]);
  });

  it('hearing that it still is changes nothing but the pass', async () => {
    const it = await saved();
    await it.choose(A, OFF);
    const file = await it.file();
    it.later(1000);
    it.server.answers = [
      { status: 200, sharing: 'off', pass: { ...PASS, pass: 'pass-2' } },
    ];
    await it.send();
    expect(await it.file()).toEqual(file);
    expect((await it.state()).sending).toEqual({
      paused: true,
      pass: { ...PASS, pass: 'pass-2' },
    });
  });

  it('what is said is not sent later either, though Claude asks in between', async () => {
    const it = await saved();
    await it.choose(A, OFF);
    await it.answer(A, { sharing: 'ask' });
    await it.say('private');
    await it.choose(A, ON);
    await it.say('public');
    await it.send();
    expect(it.sent()).toEqual([['public']]);
  });

  it('what is said is not sent either where the off never got to the state', async () => {
    const it = await saved();
    const lock = join(it.jeevesDir, A.plugin, `${SESSION_ID}.lock`);
    await writeFile(lock, 'someone');
    await it.choose(A, OFF);
    await rm(lock);
    expect((await it.state()).sending?.paused).toBeUndefined();
    await it.say('private');
    await it.choose(A, ON);
    await it.say('public');
    await it.send();
    expect(it.sent()).toEqual([['public']]);
  });

  it('nor where the state is a new one, and the next turn already notes it', async () => {
    const it = await saved();
    await it.choose(A, OFF);
    await rm(join(it.jeevesDir, A.plugin, `${SESSION_ID}.json`));
    await it.say('private');
    await it.send();
    expect((await it.state()).sending?.paused).toBe(true);
    expect(it.sent()).toEqual([]);
  });

  it("an answer that says nothing of sharing changes nothing, and isn't a failure", async () => {
    const it = await saved();
    await it.choose(A, OFF);
    it.server.answers = [{ status: 503 }];
    await it.send();
    expect((await it.state()).failures.count).toBe(0);
    expect((await it.file())?.chosen).toBeNull();
  });

  it('a pass that is refused is let go', async () => {
    const it = await saved();
    await it.choose(A, OFF);
    it.server.answers = [{ status: 401 }];
    await it.send();
    it.sent();
    await it.send();
    expect(it.sent()).toEqual([]);
  });
});

describe('an instance that may no longer be sent to', () => {
  it.each([
    // It is asked whether that changed.
    ['denied', [[]]],
    ['ask', []],
    ['wait', []],
  ] as const)('by an answer of %s gets no more text', async (sharing, sent) => {
    const it = await saved();
    it.server.answers = [{ status: 200, sharing }];
    await it.say('two');
    await it.send();
    it.sent();
    await it.send();
    expect(it.sent()).toEqual(sent);
    expect(await it.file()).toMatchObject({
      chosen: null,
      instances: { [A.plugin]: { answer: { sharing, level: null } } },
    });
  });

  it('is never sent what was said while it was denied', async () => {
    const it = await saved();
    await it.answer(A, { sharing: 'denied' });
    await it.say('private');
    await it.answer(A, ON);
    await it.send();
    expect(it.sent()).toEqual([]);
  });

  it('loses nothing said before the person chose again', async () => {
    const it = await saved();
    it.server.answers = [{ status: 200, sharing: 'ask' }];
    await it.say('two');
    await it.send();
    it.sent();
    await it.choose(A, ON);
    it.server.answers = [{ status: 200, matched: 'claude-transcript' }];
    await it.send();
    expect(it.sent()).toEqual([['two']]);
  });
});

describe('a pass', () => {
  it('is renewed by the answer to a send', async () => {
    const it = await saved();
    it.server.answers = [
      {
        status: 200,
        matched: 'claude-transcript',
        sharing: 'on',
        pass: { ...PASS, pass: 'pass-2' },
      },
    ];
    await it.say('x'.repeat(600_000), 'y'.repeat(600_000));
    await it.send();
    expect(it.server.posts.slice(1).map(({ pass }) => pass)).toEqual([
      'pass-1',
      'pass-2',
    ]);
    expect((await it.state()).sending?.pass?.pass).toBe('pass-2');
  });

  it('is kept where a later chunk of the same send fails', async () => {
    const it = await saved();
    it.server.answers = [
      { status: 200 }, // The one before.
      {
        status: 200,
        matched: 'claude-transcript',
        pass: { ...PASS, pass: 'pass-2' },
      },
      { status: 503 },
    ];
    await it.say('x'.repeat(600_000), 'y'.repeat(600_000));
    await it.send();
    expect((await it.state()).sending?.pass?.pass).toBe('pass-2');
  });

  it('that is refused ends, and nothing is lost', async () => {
    const it = await saved();
    it.server.answers = [{ status: 401 }];
    await it.say('two');
    await it.send();
    it.sent();
    await it.send();
    expect(it.sent()).toEqual([]);
    expect((await it.state()).failures.count).toBe(0);
    it.server.answers = [{ status: 200, matched: 'claude-transcript' }];
    await it.answer(A, ON);
    await it.send();
    expect(it.sent()).toEqual([['two']]);
  });

  it('that is refused while a new one arrives leaves the new one', async () => {
    const it = await saved();
    await it.say('two');
    const take = it.server.fetch.getMockImplementation();
    it.server.answers = [{ status: 401 }];
    it.server.trade = { status: 200, pass: { ...PASS, pass: 'pass-2' } };
    it.server.fetch.mockImplementationOnce(async (...args) => {
      await it.answer(A, ON);
      return take!(...args);
    });
    await it.send();
    expect((await it.state()).sending?.pass).toEqual({
      ...PASS,
      pass: 'pass-2',
    });
  });
});

describe('a log that was emptied', () => {
  it('is not gone back in', async () => {
    const it = await saved();
    const { acked } = (await it.state()).logs.main;
    await it.choose(A, OFF);
    await truncate(it.log);
    await it.choose(A, ON);
    expect((await it.state()).logs.main.acked).toBe(acked);
  });
});
