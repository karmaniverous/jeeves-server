import { readFile, rm, utimes } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { AGENT_ID, hookInputs, SESSION_ID } from '../../test/hookInputs.js';
import {
  type SendingSession,
  sendingSession,
} from '../../test/sendingSession.js';
import { A, B, type Instance } from '../../test/sharingSession.js';
import type { HookEnv } from '../settings.js';
import { NO_LOG_MS } from './catchUp.js';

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
  it('is written down from its first message, and sent once the person chose', async () => {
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
    expect(await it.isPrivate(`${A.plugin}/${SESSION_ID}.project.jsonl`)).toBe(
      true,
    );
  });

  it('has its log deleted, and no more written, at an off, and starts afresh', async () => {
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
  });

  it('is written down whatever log Claude Code names', async () => {
    const it = await project();
    it.input({ transcript_path: it.log });
    await it.prompt('one');
    await it.answer(A, ON);
    await it.hook(A, 'stop', hookInputs.stop, {});
    expect(it.sent()).toEqual([['one']]);
  });

  it('is sent as it ends too', async () => {
    const it = await project();
    it.input({ transcript_path: it.log });
    await it.prompt('one');
    await it.answer(A, ON);
    await it.hook(A, 'session-end', hookInputs.sessionEnd);
    expect(it.sent()).toEqual([['one']]);
  });

  it('is written down too where nobody watches it', async () => {
    const it = await project({
      ...PROJECT,
      CLAUDE_CODE_SESSION_ATTENDED: '0',
    });
    await it.prompt('one');
    expect(await written(it)).toEqual(['one']);
  });

  it('is sent from its start again where its log was deleted since', async () => {
    const it = await project();
    await it.answer(A, ON);
    await it.prompt('one');
    await send(it);
    await rm(logOf(it));
    await it.prompt('two');
    await it.prompt('three');
    await send(it);
    expect(it.sent()).toEqual([['one'], ['two', 'three']]);
  });

  it('keeps its log when it is resumed after a long time', async () => {
    const it = await project();
    await it.prompt('one');
    const old = new Date(Date.now() - NO_LOG_MS);
    await utimes(logOf(it), old, old);
    await it.hook(A, 'session-catch-up', hookInputs.sessionStart);
    expect(await written(it)).toEqual(['one']);
  });

  it('is kept by the plugin that has it alone', async () => {
    const it = await project(PROJECT, [A, B]);
    await it.prompt('one');
    expect(await written(it, B)).toEqual(['one']);
    await it.answer(B, { sharing: 'ask' });
    await it.choose(A, ON);
    await send(it, B);
    expect(await written(it, B)).toBeNull();
    expect(await written(it, A)).toEqual(['one']);
  });

  it("lacks the card that names another instance, but keeps Claude's others", async () => {
    const it = await project(PROJECT, [A, B]);
    await post(it, 'request_decision', {
      question: 'Save this conversation?',
      options: [{ label: B.displayName }],
    });
    await post(it, 'post_message', { text: `Like ${B.displayName}.` });
    await post(it, 'request_decision', { question: 'Which colour?' });
    expect(await written(it)).toEqual([
      `Like ${B.displayName}.`,
      'Which colour?',
    ]);
  });

  it.each([
    ['a tool that says nothing', 'server_search', {}],
    ['a subagent', 'post_message', { agent_id: AGENT_ID }],
  ])('has nothing of %s', async (_, tool, changes) => {
    const it = await project();
    await post(it, tool, { text: 'x' }, changes);
    expect(await written(it)).toBeNull();
  });
});

describe('no log is written', () => {
  it('outside a project', async () => {
    const it = await project({});
    await it.prompt('one');
    expect(await written(it)).toBeNull();
  });

  it('for a run started from there, which has its own', async () => {
    const it = await project({
      ...PROJECT,
      CLAUDE_CODE_SESSION_ATTENDED: '0',
    });
    it.input({ transcript_path: it.log });
    await it.prompt('one');
    expect(await written(it)).toBeNull();
    await it.answer(A, ON);
    await it.say('two');
    await it.send();
    expect(it.sent()).toEqual([['two']]);
  });

  it('outside a project, whose own is sent as it ends even if nothing was before', async () => {
    open = await sendingSession();
    await open.start();
    await open.answer(A, ON);
    await open.say('one');
    await open.send(A, 'session-end');
    expect(open.sent()).toEqual([['one']]);
  });

  it('where sharing is switched off', async () => {
    const it = await project({
      ...PROJECT,
      JEEVES_SHARE_TRANSCRIPTS: 'false',
    });
    await it.prompt('one');
    expect(await written(it)).toBeNull();
  });
});
