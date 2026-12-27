import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { StateFile } from '../contracts/stateFile.js';
import { filled } from '../test/filled.js';
import { hookInputs, SESSION_ID, stdinOf } from '../test/hookInputs.js';
import {
  hookRun,
  INSTANCE,
  stateOf,
  T0,
  type TempPlugin,
  tempPlugin,
  writeNewStateOf,
} from '../test/hookPlugin.js';
import type { HookRun } from './context.js';
import { runHook } from './run.js';
import { MAX_REMINDERS } from './searchFirst.js';
import { quote, TEMPLATES } from './text.js';
import { toolPrefixes } from './toolNames.js';

const { local: LOCAL, connector: CONNECTOR } = toolPrefixes(INSTANCE.plugin);
const OTHER = 'mcp__plugin_jeeves-other-org_jeeves-other-org__';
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

const pre = (changes: Record<string, unknown>, overrides?: Partial<HookRun>) =>
  run('pre-tool-use', hookInputs.preToolUseGrep, changes, overrides);

const post = (tool_name: string | undefined, overrides?: Partial<HookRun>) =>
  run('post-tool-use', hookInputs.postToolUseMcp, { tool_name }, overrides);

const withState = async (changes: Partial<StateFile>) => {
  plugin ??= await tempPlugin();
  await writeNewStateOf(plugin, changes);
};

describe('the PreToolUse hook', () => {
  it('asks before a delete, naming the path', async () => {
    const output = await pre({
      tool_name: `${LOCAL}server_path_delete`,
      tool_input: { path: 'j/old' },
    });
    expect(output?.hookSpecificOutput).toEqual({
      hookEventName: 'PreToolUse',
      permissionDecision: 'ask',
      permissionDecisionReason: filled(TEMPLATES.pathDelete, {
        path: 'j/old',
        name: INSTANCE.displayName,
      }),
    });
  });

  it('denies a fetch of the instance before any reminder', async () => {
    const output = await pre({
      tool_name: 'WebFetch',
      tool_input: { url: 'https://jeeves.example.com/browse/j/a.md' },
    });
    expect(output?.hookSpecificOutput?.permissionDecision).toBe('deny');
  });

  it("limits the researcher to the instance's read tools", async () => {
    const researcher = {
      agent_id: 'a1',
      agent_type: `${INSTANCE.plugin}:researcher`,
    };
    const allowed = await pre({
      ...researcher,
      tool_name: `${LOCAL}server_search`,
    });
    expect(allowed?.hookSpecificOutput?.permissionDecision).toBe('allow');
    const denied = await pre({
      ...researcher,
      tool_name: `${LOCAL}server_file_write`,
    });
    expect(denied?.hookSpecificOutput?.permissionDecision).toBe('deny');
  });

  it("follows the connector's name once a cloud session has seen it", async () => {
    await withState({ ownNameSeen: true });
    const researcher = {
      agent_id: 'a1',
      agent_type: `${INSTANCE.plugin}:researcher`,
    };
    const other = await pre(
      { ...researcher, tool_name: `${OTHER}server_search` },
      CLOUD,
    );
    expect(other?.hookSpecificOutput?.permissionDecision).toBe('deny');
    const own = await pre(
      { ...researcher, tool_name: `${CONNECTOR}server_search` },
      CLOUD,
    );
    expect(own?.hookSpecificOutput?.permissionDecision).toBe('allow');
  });

  /** The reminder after a call of this tool, naming this search tool. */
  const reminder = (tool: string, search: string): string =>
    filled(TEMPLATES.reminder, {
      search,
      description: quote(INSTANCE.description),
      tool,
    });

  it('reminds Claude to search first, at most three times a group', async () => {
    const texts: (string | undefined)[] = [];
    for (let i = 0; i <= MAX_REMINDERS; i++)
      texts.push((await pre({}))?.hookSpecificOutput?.additionalContext);
    const search = `\`${LOCAL}server_search\``;
    expect(texts).toEqual([
      ...Array<string>(MAX_REMINDERS).fill(reminder('Grep', search)),
      undefined,
    ]);
    expect((await stateOf(plugin!)).reminders.filesystem.count).toBe(
      MAX_REMINDERS,
    );
    const web = await pre({ tool_name: 'WebSearch', tool_input: {} });
    expect(web?.hookSpecificOutput?.additionalContext).toBe(
      reminder('WebSearch', search),
    );
  });

  it('names the search tool on the instance in a cloud session that has not seen it', async () => {
    const output = await pre({}, CLOUD);
    expect(output?.hookSpecificOutput?.additionalContext).toBe(
      reminder('Grep', `\`server_search\` on ${INSTANCE.displayName}`),
    );
  });

  it('gives no reminder once a search answered it', async () => {
    await pre({});
    await post(`${LOCAL}server_search`);
    expect(await pre({})).toBeNull();
  });

  it.each([
    ['inside a subagent', hookInputs.preToolUseInSubagent, {}],
    [
      'for a tool no reminder follows',
      hookInputs.preToolUseGrep,
      { tool_name: 'Read' },
    ],
    ['for an MCP tool it does not guard', hookInputs.preToolUseMcp, {}],
  ])('says nothing %s', async (_, input, changes) => {
    expect(await run('pre-tool-use', input, changes)).toBeNull();
  });

  it("says nothing while another hook holds the session's lock", async () => {
    plugin = await tempPlugin();
    await mkdir(plugin.stateDir, { recursive: true });
    await writeFile(join(plugin.stateDir, `${SESSION_ID}.lock`), 'other');
    expect(await pre({})).toBeNull();
  });

  it('reads a call without a tool name as no tool', async () => {
    expect(await pre({ tool_name: undefined })).toBeNull();
  });
});

describe('the PostToolUse hook', () => {
  it("marks the session searched after the instance's search", async () => {
    await pre({});
    expect(await post(`${LOCAL}server_search`)).toBeNull();
    const state = await stateOf(plugin!);
    expect(state.searched).toBe(true);
    expect(state.reminders.filesystem).toEqual({ count: 1, answered: true });
  });

  it("leaves the state alone after another instance's search or another tool", async () => {
    await withState({});
    await post(`${OTHER}server_search`);
    await post(`${LOCAL}server_browse`);
    expect((await stateOf(plugin!)).searched).toBe(false);
  });

  it("learns the connector's own name in a cloud session", async () => {
    await withState({});
    await post(`${CONNECTOR}server_browse`, CLOUD);
    const state = await stateOf(plugin!);
    expect(state.ownNameSeen).toBe(true);
    expect(state.searched).toBe(false);
    await post(`${CONNECTOR}server_search`, CLOUD);
    expect((await stateOf(plugin!)).searched).toBe(true);
  });

  it('counts any Jeeves search in a cloud session that has not seen its own name', async () => {
    await withState({});
    await post(`${OTHER}server_search`, CLOUD);
    const state = await stateOf(plugin!);
    expect(state.searched).toBe(true);
    expect(state.ownNameSeen).toBe(false);
  });

  it("writes nothing once the connector's name is known and no search ran", async () => {
    await withState({ ownNameSeen: true });
    await post(`${CONNECTOR}server_browse`, {
      ...CLOUD,
      now: () => new Date('2026-12-15T02:00:00.000Z'),
    });
    expect((await stateOf(plugin!)).updatedAt).toBe(T0.toISOString());
  });

  it("takes only a Jeeves tool as the connector's own name", async () => {
    await withState({});
    await post(`${CONNECTOR}other_tool`, CLOUD);
    expect((await stateOf(plugin!)).ownNameSeen).toBe(false);
  });

  it("doesn't take the local plugin's name as the connector's", async () => {
    await withState({});
    await post(`${LOCAL}server_browse`, CLOUD);
    expect((await stateOf(plugin!)).ownNameSeen).toBe(false);
  });

  it('reads a call without a tool name as no tool', async () => {
    await withState({});
    await post(undefined);
    expect((await stateOf(plugin!)).searched).toBe(false);
  });
});
