import { afterEach, describe, expect, it } from 'vitest';

import { hookInputs, SESSION_ID, stdinOf } from '../test/hookInputs.js';
import {
  hookRun,
  INSTANCE,
  T0,
  type TempPlugin,
  tempPlugin,
  writeStateOf,
} from '../test/hookPlugin.js';
import type { HookRun } from './context.js';
import { runHook } from './run.js';
import { newState } from './state/store.js';

const LOCAL = `mcp__plugin_${INSTANCE.plugin}_${INSTANCE.plugin}__`;
const CONNECTOR = `mcp__${INSTANCE.plugin}__`;
const CLOUD = { env: { CLAUDE_CODE_REMOTE: 'true' } };

let plugin: TempPlugin | undefined;
afterEach(async () => {
  await plugin?.remove();
  plugin = undefined;
});

const run = async (
  event: string,
  input: object,
  changes: Record<string, unknown> = {},
  overrides: Partial<HookRun> = {},
) => {
  plugin ??= await tempPlugin();
  return runHook(event, hookRun(plugin, stdinOf(input, changes), overrides));
};

const seenOwnName = async () => {
  plugin ??= await tempPlugin();
  await writeStateOf(plugin, {
    ...newState(
      { sessionId: SESSION_ID, cwd: '/w', decideShare: () => false },
      T0.toISOString(),
    ),
    ownNameSeen: true,
  });
};

const prompt = (text: string | undefined, overrides?: Partial<HookRun>) =>
  run(
    'user-prompt-submit',
    hookInputs.userPromptSubmit,
    { prompt: text },
    overrides,
  );

describe('the SubagentStart hook', () => {
  it('gives a subagent the corpus note', async () => {
    const output = await run('subagent-start', hookInputs.subagentStart);
    expect(output?.hookSpecificOutput?.hookEventName).toBe('SubagentStart');
    const text = output?.hookSpecificOutput?.additionalContext ?? '';
    expect(text).toContain(INSTANCE.description);
    expect(text).toContain(`\`${LOCAL}server_search\``);
  });

  it("names the connector's tool once a cloud session has seen it", async () => {
    await seenOwnName();
    const output = await run(
      'subagent-start',
      hookInputs.subagentStart,
      {},
      CLOUD,
    );
    expect(output?.hookSpecificOutput?.additionalContext).toContain(
      `\`${CONNECTOR}server_search\``,
    );
  });
});

describe('the UserPromptSubmit hook', () => {
  it('gives the browse path of each instance link once', async () => {
    const page = 'https://jeeves.example.com/browse/j/specs/a%20b.md';
    const output = await prompt(
      `Compare ${page} with https://jeeves.example.com/api/raw/j/c.md?k=x, and ${page} again. Ignore https://other.example.com/browse/j/d.md.`,
    );
    expect(output?.hookSpecificOutput).toEqual({
      hookEventName: 'UserPromptSubmit',
      additionalContext: [
        `${page} is \`j/specs/a b.md\` on Jeeves (jeeves.example.com): read it with \`${LOCAL}server_file_content\`.`,
        `https://jeeves.example.com/api/raw/j/c.md?k=x is \`j/c.md\` on Jeeves (jeeves.example.com): read it with \`${LOCAL}server_file_content\`.`,
      ].join('\n'),
    });
  });

  it('names the tool on the instance in a cloud session that has not seen it', async () => {
    const output = await prompt(
      'Read https://jeeves.example.com/browse/j/a.md',
      CLOUD,
    );
    expect(output?.hookSpecificOutput?.additionalContext).toContain(
      'read it with `server_file_content` on Jeeves (jeeves.example.com)',
    );
  });

  it("names the connector's tool once a cloud session has seen it", async () => {
    await seenOwnName();
    const output = await prompt(
      'Read https://jeeves.example.com/browse/j/a.md',
      CLOUD,
    );
    expect(output?.hookSpecificOutput?.additionalContext).toContain(
      `\`${CONNECTOR}server_file_content\``,
    );
  });

  it.each([
    'Search for the spec, then summarise it.',
    'Check https://jeeves.example.com/status and https://jeeves.example.com/browse/',
  ])('says nothing without a page link: %s', async (text) => {
    expect(await prompt(text)).toBeNull();
  });

  it('says nothing for input without a prompt', async () => {
    expect(await prompt(undefined)).toBeNull();
  });
});
