import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { PASS } from '../../test/eventServer.js';
import { hookInputs, SESSION_ID } from '../../test/hookInputs.js';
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

/** A session of long ago that is saved at A, with "one" unsent. */
const unsent = async (): Promise<SendingSession> => {
  open = await sendingSession([A, B]);
  await open.start();
  await open.answer(B, OFF);
  await open.answer(A, ON);
  await open.say('one');
  return open;
};

/** A later session starts. */
const catchUp = async (it: SendingSession): Promise<void> => {
  await it.hook(A, 'session-catch-up', hookInputs.sessionStart, {
    session_id: 'later',
  });
};

describe("an earlier session's rest", () => {
  it('goes with the pass of that session', async () => {
    const it = await unsent();
    await catchUp(it);
    expect(it.server.posts).toMatchObject([
      { pass: PASS.pass, chunk: { sessionId: SESSION_ID } },
    ]);
    await catchUp(it);
    expect(it.server.posts).toHaveLength(1);
  });

  it('stays where another instance has that session, or none is known to', async () => {
    const it = await unsent();
    await it.choose(A, OFF);
    await it.choose(B, ON);
    await catchUp(it);
    await it.choose(B, OFF);
    await it.choose(A, ON);
    await it.say('two');
    await rm(join(it.jeevesDir, 'sessions', `${SESSION_ID}.json`));
    await catchUp(it);
    expect(it.sent()).toEqual([]);
  });

  it('has what the instance says of sharing noted for that session', async () => {
    const it = await unsent();
    it.server.answers = [{ status: 200, sharing: 'off' }];
    await catchUp(it);
    expect((await it.file())?.chosen).toBeNull();
    expect((await it.state()).sending?.paused).toBe(true);
  });
});
