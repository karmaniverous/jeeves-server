import { appendFile, truncate } from 'node:fs/promises';

import { afterEach, describe, expect, it } from 'vitest';

import { PASS } from '../../test/eventServer.js';
import {
  type SendingSession,
  sendingSession,
} from '../../test/sendingSession.js';
import { A, B, type Instance } from '../../test/sharingSession.js';
import { check, QUIETLY } from '../../test/sharingTexts.js';

let open: SendingSession | undefined;
afterEach(async () => {
  await open?.remove();
  open = undefined;
});

const ON = { sharing: 'on', level: 'session' } as const;
const OFF = { sharing: 'off', level: 'session' } as const;

const DAY = 24 * 60 * 60 * 1000;

/** A session that is saved, with "one" sent. */
const saved = async (
  instances: readonly Instance[] = [A],
): Promise<SendingSession> => {
  open = await sendingSession(instances);
  await open.start();
  for (const at of instances) if (at !== A) await open.answer(at, OFF);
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
