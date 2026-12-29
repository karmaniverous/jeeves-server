import { afterEach, describe, expect, it } from 'vitest';

import { filled } from '../../test/filled.js';
import { hookInputs, SESSION_ID } from '../../test/hookInputs.js';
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
  it.each([
    ["another instance's", sharingTool(B)],
    ["a connector's of another name", 'mcp__my-files__server_sharing'],
  ])(
    'is not decided for %s',
    {
      meta: {
        harm: 'access',
        catches:
          "Another connector's tool of the same name runs without the person being asked.",
      },
    },
    async (_, tool) => {
      expect(await call(await started(), tool)).toBeNull();
    },
  );
});

describe('starting a session', () => {
  it.each<[string, Says]>([
    ['a setting of its own', { sharing: 'on', level: 'session' }],
    ['one from its parent', { sharing: 'off', level: 'parent' }],
    ['a question still open', { sharing: 'ask' }],
    ['a parent still without an answer', { sharing: 'wait' }],
  ])(
    'is held back once without the parent line, with %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A session started from one that must not be saved is saved, because it never learns which session started it.',
      },
    },
    async (_, says) => {
      const it = await started(says);
      expect(await call(it, START, { instructions: 'Go.' })).toEqual(HELD);
      expect(await call(it, START, { instructions: 'Go.' })).toBeNull();
    },
  );
});
