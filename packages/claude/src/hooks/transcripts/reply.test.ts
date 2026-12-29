import { setTimeout as sleep } from 'node:timers/promises';

import { afterEach, describe, expect, it } from 'vitest';

import { hookInputs } from '../../test/hookInputs.js';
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

describe('while the hook waits for the reply', () => {
  it(
    'a no of the person holds',
    {
      meta: {
        harm: 'access',
        catches:
          'A no given while the hook waits for the last reply is ignored, and the turn is sent.',
      },
    },
    async () => {
      const it = await saved();
      await it.say('one');
      const sending = end(it, 'Never written.');
      await sleep(300);
      await it.choose(A, OFF);
      await sending;
      expect(it.sent().flat()).toEqual([]);
    },
  );
});
