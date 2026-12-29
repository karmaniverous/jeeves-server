import { describe, expect, it } from 'vitest';

import { filled } from '../../test/filled.js';
import { endText, namesIn, sendAll } from '../../test/outboxSession.js';
import type { SendingSession } from '../../test/sendingSession.js';
import { A } from '../../test/sharingSession.js';
import { ON, refusal, started } from '../../test/startedSession.js';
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
  it(
    'has Claude send at once where the network refuses the instance, and tells the person once',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'Where the network refuses the instance, the conversation is not saved and nobody is told.',
      },
    },
    async () => {
      const it = await refused();
      const first = await endText(it);
      expect(first.text).toBe(told(first, 'blocked'));
      expect(await sendAll(it, first.files)).toEqual(['one']);
      await it.say('two');
      const next = await endText(it);
      expect(next.text).toBe(told(next));
      expect(await sendAll(it, next.files)).toEqual(['two']);
    },
  );

  it(
    'has Claude send after two failed sends in a row, on any computer, until one gets through',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'Sends that keep failing are neither handed to Claude nor mentioned to the person.',
      },
    },
    async () => {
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
    },
  );
});
