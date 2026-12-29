import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { hookInputs, SESSION_ID } from '../../test/hookInputs.js';
import {
  type SendingSession,
  sendingSession,
} from '../../test/sendingSession.js';
import { A, type Instance } from '../../test/sharingSession.js';
import type { HookEnv } from '../settings.js';

let open: SendingSession | undefined;
afterEach(async () => {
  await open?.remove();
  open = undefined;
});

const ON = { sharing: 'on', level: 'session' } as const;
const OFF = { sharing: 'off', level: 'session' } as const;

const PROJECT: HookEnv = {
  CLAUDE_CODE_REMOTE: 'true',
  CLAUDE_CODE_PROJECTS_SESSION: '1',
  CLAUDE_CODE_ENTRYPOINT: 'remote_projects',
};

/** A session in a claude.ai project, where Claude Code keeps no log. */
const project = async (
  env: HookEnv = PROJECT,
  instances: Parameters<typeof sendingSession>[0] = [A],
): Promise<SendingSession> => {
  open = await sendingSession(instances, env);
  open.input({ transcript_path: '' });
  await open.start();
  return open;
};

const logOf = (it: SendingSession, { plugin }: Instance = A): string =>
  join(it.jeevesDir, plugin, `${SESSION_ID}.project.jsonl`);

/** What the plugin wrote down, or `null` without a log. */
const written = async (
  it: SendingSession,
  at?: Instance,
): Promise<string[] | null> => {
  const text = await readFile(logOf(it, at), 'utf8').catch(() => null);
  return (
    text
      ?.trimEnd()
      .split('\n')
      .map((line) => {
        const { message } = JSON.parse(line) as {
          message: { content: string | { text: string }[] };
        };
        return typeof message.content === 'string'
          ? message.content
          : message.content[0].text;
      }) ?? null
  );
};

/** Claude posts something. */
const post = (
  it: SendingSession,
  tool: string,
  input: object,
  changes: object = {},
) =>
  it.hook(A, 'post-tool-use', hookInputs.postToolUseMcp, {
    tool_name: `mcp__host__${tool}`,
    tool_input: input,
    ...changes,
  });

/** The turn ends, in a session without a log. */
const send = (it: SendingSession, at: Instance = A) =>
  it.hook(at, 'stop', hookInputs.stop, { transcript_path: '' });

describe("a claude.ai project's session", () => {
  it(
    'is written down from its first message, and sent once the person chose',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          "A claude.ai project's conversation is not written down, so nothing of it is saved.",
      },
    },
    async () => {
      const it = await project();
      await it.prompt('Hello');
      await post(it, 'post_message', { text: 'Hi.' });
      await send(it);
      expect(it.sent()).toEqual([]);
      await it.choose(A, ON);
      await send(it);
      expect(it.sent()).toEqual([
        ['Hello', JSON.stringify([{ type: 'text', text: 'Hi.' }])],
      ]);
      expect(
        await it.isPrivate(`${A.plugin}/${SESSION_ID}.project.jsonl`),
      ).toBe(true);
    },
  );

  it(
    'has its log deleted, and no more written, at an off, and starts afresh',
    {
      meta: {
        harm: 'access',
        catches:
          "A project's conversation is still written down and sent after the person said no.",
      },
    },
    async () => {
      const it = await project();
      await it.answer(A, ON);
      await it.prompt('one');
      await send(it);
      await it.choose(A, OFF);
      expect(await written(it)).toBeNull();
      await it.prompt('private');
      expect(await written(it)).toBeNull();
      await it.choose(A, ON);
      it.sent();
      await it.prompt('two');
      await send(it);
      expect(it.sent()).toEqual([['two']]);
    },
  );
});
