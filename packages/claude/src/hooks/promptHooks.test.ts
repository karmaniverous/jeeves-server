import { afterEach, describe, expect, it } from 'vitest';

import { filled } from '../test/filled.js';
import { hookInputs, stdinOf } from '../test/hookInputs.js';
import {
  hookRun,
  INSTANCE,
  type TempPlugin,
  tempPlugin,
  writeNewStateOf,
} from '../test/hookPlugin.js';
import type { HookRun } from './context.js';
import { runHook } from './run.js';
import { TEMPLATES } from './text.js';
import { toolPrefixes } from './toolNames.js';

const { local: LOCAL, connector: CONNECTOR } = toolPrefixes(INSTANCE.plugin);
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
  await writeNewStateOf(plugin, { ownNameSeen: true });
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
  /** What the hook says of one link. */
  const said = (link: string, path: string, tool: string): string =>
    filled(TEMPLATES.browsePath, {
      link,
      path,
      name: INSTANCE.displayName,
      tool,
    });

  it('gives the browse path of each instance link once', async () => {
    const page = 'https://jeeves.example.com/browse/j/specs/a%20b.md';
    const tool = `\`${LOCAL}server_file_content\``;
    const output = await prompt(
      `Compare ${page} with https://jeeves.example.com/api/raw/j/c.md?k=x, and ${page} again. Ignore https://other.example.com/browse/j/d.md.`,
    );
    expect(output?.hookSpecificOutput).toEqual({
      hookEventName: 'UserPromptSubmit',
      additionalContext: [
        said(page, 'j/specs/a b.md', tool),
        said('https://jeeves.example.com/api/raw/j/c.md?k=x', 'j/c.md', tool),
      ].join('\n'),
    });
  });

  it('names the tool on the instance in a cloud session that has not seen it', async () => {
    const link = 'https://jeeves.example.com/browse/j/a.md';
    const output = await prompt(`Read ${link}`, CLOUD);
    expect(output?.hookSpecificOutput?.additionalContext).toBe(
      said(
        link,
        'j/a.md',
        `\`server_file_content\` on ${INSTANCE.displayName}`,
      ),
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
