import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { SESSION_ID } from '../../test/hookInputs.js';
import {
  type SendingSession,
  sendingSession,
} from '../../test/sendingSession.js';
import { A, B } from '../../test/sharingSession.js';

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

  it(
    'sends the other instance only what is said from then on',
    {
      meta: {
        harm: 'access',
        catches:
          'After a change to another instance, that one also gets what was said before.',
      },
    },
    async () => {
      const it = await atA();
      await it.say('two');
      await it.choose(A, OFF);
      await it.choose(B, ON);
      await it.say('three');
      await it.send(A);
      await it.send(B);
      expect(it.sent()).toEqual([['three']]);
      expect(it.server.fetch.mock.lastCall?.[0]).toBe(`${B.publicUrl}/event`);
    },
  );

  it(
    'keeps private what was said between a no and a yes that found the state busy',
    {
      meta: {
        harm: 'access',
        catches: 'What was said between a no and a yes is sent after all.',
      },
    },
    async () => {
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
    },
  );
});
