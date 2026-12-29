import { describe, expect, it } from 'vitest';

import { hookInputs } from '../../test/hookInputs.js';
import { chooseOther, inMain, ON, project } from '../../test/outboxSession.js';
import type { SendingSession } from '../../test/sendingSession.js';
import { A } from '../../test/sharingSession.js';
import type { HookEnv } from '../settings.js';
import { HEALTH_PATH } from './reach.js';

/** The chat moves to an environment whose network lets the hooks through. */
const opened = (it: SendingSession): void => {
  it.server.shut = undefined;
};

/** What the hook that sends does at a turn's end. */
const send = async (it: SendingSession): Promise<string[][]> => {
  await it.hook(A, 'stop', hookInputs.stop, { transcript_path: '' });
  return it.sent();
};

/** The main chat, in an environment whose network lets the hooks through. */
const openChat = async (env: HookEnv = {}): Promise<SendingSession> => {
  const it = await project([A], env);
  opened(it);
  await it.prompt(inMain('one'));
  await it.choose(A, ON);
  return it;
};

describe("a project's main chat", () => {
  /** Something happens while the network is tried out. */
  const during = (it: SendingSession, happens: () => Promise<unknown>) => {
    const answer = it.server.fetch.getMockImplementation();
    it.server.fetch.mockImplementation(async (url, init) => {
      if ((url as string).endsWith(HEALTH_PATH)) await happens();
      return answer?.(url, init) ?? new Response();
    });
  };

  it(
    'is sent nowhere once another instance has it, chosen while the network is tried',
    {
      meta: {
        harm: 'access',
        catches:
          "A project's main chat is sent to this instance after the person chose another one.",
      },
    },
    async () => {
      const it = await openChat();
      during(it, () => chooseOther(it));
      expect(await send(it)).toEqual([]);
    },
  );
});
