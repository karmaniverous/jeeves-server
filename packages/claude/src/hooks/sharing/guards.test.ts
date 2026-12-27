import { afterEach, describe, expect, it } from 'vitest';

import { filled } from '../../test/filled.js';
import { AGENT_ID, hookInputs, SESSION_ID } from '../../test/hookInputs.js';
import {
  A,
  B,
  type Says,
  type SharingSession,
  sharingSession,
  sharingTool,
} from '../../test/sharingSession.js';
import { decisionOutput } from '../output.js';
import { TEMPLATES } from '../text.js';

const START = 'mcp__hearthbot__start_thread';
const LINE = `Jeeves parent session: ${SESSION_ID}`;
const HELD = decisionOutput(
  'deny',
  filled(TEMPLATES.sharingParentLine, { session: SESSION_ID }),
);

let session: SharingSession | undefined;
afterEach(async () => {
  await session?.remove();
  session = undefined;
});

const started = async (...says: Says[]) => {
  session = await sharingSession([A]);
  await session.start();
  for (const said of says) await session.answer(A, said);
  return session;
};

const call = (
  it: SharingSession,
  tool: string,
  input: object = {},
  changes: Record<string, unknown> = {},
) =>
  it.hook(A, 'pre-tool-use', hookInputs.preToolUseGrep, {
    tool_name: tool,
    tool_input: input,
    ...changes,
  });

describe("a call of the instance's own server_sharing", () => {
  it('is allowed without a prompt', async () => {
    const it = await started();
    expect(await call(it, sharingTool(A))).toEqual(decisionOutput('allow'));
  });

  it.each([
    ["another instance's", sharingTool(B)],
    ["a connector's of another name", 'mcp__my-files__server_sharing'],
  ])('is not decided for %s', async (_, tool) => {
    expect(await call(await started(), tool)).toBeNull();
  });

  it('is not allowed inside a subagent', async () => {
    const it = await started();
    expect(
      await call(it, sharingTool(A), {}, { agent_id: AGENT_ID }),
    ).toBeNull();
  });
});

describe('a card with choices', () => {
  it.each([
    'AskUserQuestion',
    'mcp__hearthbot__ask_decision',
    'mcp__hearthbot__request_decision',
  ])('counts as the question when it names the instance: %s', async (tool) => {
    const it = await started({ sharing: 'ask' });
    const question = `Save this conversation to ${A.displayName}?`;
    expect(await call(it, tool, { question })).toBeNull();
    expect((await it.file())?.asked).toBe(true);
  });

  it.each([
    ['one about something else', 'AskUserQuestion', 'Which colour?'],
    ['another tool', 'mcp__x__post_message', A.displayName],
  ])('does not for %s', async (_, tool, question) => {
    const it = await started({ sharing: 'ask' });
    await call(it, tool, { question });
    expect((await it.file())?.asked).toBe(false);
  });
});

describe('starting a session', () => {
  it('is held back before the instances have answered', async () => {
    expect(await call(await started(), START)).toEqual(HELD);
  });

  it.each<[string, Says]>([
    ['a setting of its own', { sharing: 'on', level: 'session' }],
    ['one from its parent', { sharing: 'off', level: 'parent' }],
    ['a question still open', { sharing: 'ask' }],
    ['a parent still without an answer', { sharing: 'wait' }],
  ])('is held back once without the parent line, with %s', async (_, says) => {
    const it = await started(says);
    expect(await call(it, START, { instructions: 'Go.' })).toEqual(HELD);
    expect(await call(it, START, { instructions: 'Go.' })).toBeNull();
  });

  it.each(['mcp__hearthbot__start_thread', 'mcp__c__create_trigger'])(
    'is recognised as %s',
    async (tool) => {
      const it = await started({ sharing: 'ask' });
      expect(await call(it, tool)).toEqual(HELD);
    },
  );

  it('goes ahead with the line', async () => {
    const it = await started({ sharing: 'ask' });
    const instructions = `Go.\n${LINE}\n`;
    expect(await call(it, START, { instructions })).toBeNull();
    // And isn't counted as the one time.
    expect(await call(it, START)).toEqual(HELD);
  });

  it.each<[string, Says]>([
    ["the person's", { sharing: 'on', level: 'person' }],
    ["the project's", { sharing: 'on', level: 'project' }],
  ])('goes ahead under %s setting, which it finds itself', async (_, says) => {
    expect(await call(await started(says), START)).toBeNull();
  });

  it('goes ahead where nothing is asked', async () => {
    session = await sharingSession([A], { JEEVES_SHARE_TRANSCRIPTS: 'false' });
    await session.start();
    expect(await call(session, START)).toBeNull();
  });
});
