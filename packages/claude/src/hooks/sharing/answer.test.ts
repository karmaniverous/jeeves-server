import { afterEach, describe, expect, it } from 'vitest';

import { hookInputs, SESSION_ID } from '../../test/hookInputs.js';
import {
  A,
  B,
  type Says,
  sharingResponse,
  type SharingSession,
  sharingSession,
  sharingTool,
} from '../../test/sharingSession.js';

const ON: Says = { sharing: 'on', level: 'person' };

let session: SharingSession | undefined;
afterEach(async () => {
  await session?.remove();
  session = undefined;
});

const started = async () => {
  session = await sharingSession();
  await session.start();
  return session;
};

describe('answers', () => {
  it.each<[string, object]>([
    [
      "another instance's",
      { tool_response: sharingResponse(B, { ...ON, tell: false }) },
    ],
    ["another session's", { tool_input: { session: 'other' } }],
    ["another tool's", { tool_name: 'mcp__x__server_search' }],
    ['a failed call', { tool_response: 'Error: 502' }],
  ])('are not taken from %s', async (_, changes) => {
    const it = await started();
    await it.hook(A, 'post-tool-use', hookInputs.postToolUseMcp, {
      tool_name: sharingTool(A),
      tool_input: { session: SESSION_ID },
      tool_response: sharingResponse(A, { ...ON, tell: false }),
      ...changes,
    });
    expect((await it.file())?.instances[A.plugin].answer).toBeUndefined();
  });

  it.each<[string, (response: { content: { text: string }[] }) => unknown]>([
    ['its content alone', ({ content }) => content],
    ['its text alone', ({ content }) => content[0].text],
    ['its values', ({ content }) => JSON.parse(content[0].text) as unknown],
  ])('are read from a response that is %s', async (_, shape) => {
    const it = await started();
    const response = sharingResponse(A, { ...ON, tell: false });
    await it.hook(A, 'post-tool-use', hookInputs.postToolUseMcp, {
      // A connector under a name of its own.
      tool_name: 'mcp__my-files__server_sharing',
      tool_input: { session: SESSION_ID },
      tool_response: shape(response as { content: { text: string }[] }),
    });
    expect((await it.file())?.chosen).toBe(A.plugin);
  });
});
