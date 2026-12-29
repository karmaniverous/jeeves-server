import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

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
  it(
    'only the setting is asked for, and what was said is never sent',
    {
      meta: {
        harm: 'access',
        catches:
          'What was said while sharing was off is sent once it is on again.',
      },
    },
    async () => {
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
    },
  );

  it(
    'what is said is not sent either where the off never got to the state',
    {
      meta: {
        harm: 'access',
        catches:
          'A no that could not be noted at once is forgotten, and what was said under it is sent.',
      },
    },
    async () => {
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
    },
  );
});

describe('an instance that may no longer be sent to', () => {
  it.each([
    // It is asked whether that changed.
    ['denied', [[]]],
    ['ask', []],
    ['wait', []],
  ] as const)(
    'by an answer of %s gets no more text',
    {
      meta: {
        harm: 'access',
        catches:
          'The hooks go on sending text to an instance that has just answered that it may not have it.',
      },
    },
    async (sharing, sent) => {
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
    },
  );
});

describe('a pass', () => {
  it(
    'that is refused ends, and nothing is lost',
    {
      meta: {
        harm: 'data-loss',
        catches: 'What was said while the pass had run out is never sent.',
      },
    },
    async () => {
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
    },
  );
});
