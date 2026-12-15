import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { hookInputs, SESSION_ID, stdinOf } from '../test/hookInputs.js';
import {
  hookRun,
  INSTANCE,
  stateOf,
  T0,
  type TempPlugin,
  tempPlugin,
  writeStateOf,
} from '../test/hookPlugin.js';
import type { HookFetch } from './context.js';
import type { HookOutput } from './output.js';
import { runHook } from './run.js';
import { newState } from './state/store.js';

let plugin: TempPlugin | undefined;
afterEach(async () => {
  await plugin?.remove();
  plugin = undefined;
});

/** A `/status` that serves another plugin version on an older server. */
const outdated: HookFetch = vi.fn(() =>
  Promise.resolve(
    Response.json({
      version: '3.19.0',
      claude: { plugin: { name: INSTANCE.plugin, version: '0.2.0+99999999' } },
    }),
  ),
);

/** The context a hook added. */
const contextOf = (output: HookOutput | null): string =>
  output?.hookSpecificOutput?.additionalContext ?? '';

/**
 * Runs the hook.
 *
 * @param input - The recorded input.
 * @param overrides - What to change in the run.
 * @returns Its output.
 */
const start = async (
  input: object = hookInputs.sessionStart,
  overrides: Parameters<typeof hookRun>[2] = {},
) => {
  plugin ??= await tempPlugin();
  return runHook('session-start', hookRun(plugin, stdinOf(input), overrides));
};

describe('the SessionStart hook', () => {
  it('grounds Claude, gives the thread id and the status notes, once', async () => {
    const fetch = vi.fn(outdated);
    const text = contextOf(await start(hookInputs.sessionStart, { fetch }));
    expect(text).toContain('search it first');
    expect(text).toContain(`\`${SESSION_ID}\``);
    expect(text).toContain('runs jeeves-server 3.19.0, outside the range');
    expect(text).toContain('an update to the `jeeves-example-com` plugin');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does nothing in a session another copy already claimed', async () => {
    await start();
    const fetch = vi.fn(outdated);
    expect(await start(hookInputs.sessionStart, { fetch })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([hookInputs.sessionCompact, hookInputs.sessionResume])(
    'grounds again on compaction and resume, and repeats nothing else',
    async (input) => {
      await start();
      const fetch = vi.fn(outdated);
      const text = contextOf(await start(input, { fetch }));
      expect(text).toContain('search it first');
      expect(text).toContain(`\`${SESSION_ID}\``);
      expect(text).not.toContain('update');
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('grounds without status notes when the instance is unreachable', async () => {
    const text = contextOf(await start());
    expect(text).toContain('search it first');
    expect(text).not.toContain('jeeves-server 3');
  });

  it('gives no update notice when its manifest has no version', async () => {
    plugin = await tempPlugin({ manifest: null });
    const text = contextOf(
      await start(hookInputs.sessionStart, { fetch: outdated }),
    );
    expect(text).toContain('outside the range');
    expect(text).not.toContain('an update');
  });

  it("names the connector's search tool in a cloud session that has seen it", async () => {
    plugin = await tempPlugin();
    await writeStateOf(plugin, {
      ...newState(
        { sessionId: SESSION_ID, cwd: '/w', decideShare: () => false },
        T0.toISOString(),
      ),
      ownNameSeen: true,
    });
    const text = contextOf(
      await start(hookInputs.sessionStart, {
        env: { CLAUDE_CODE_REMOTE: 'true' },
      }),
    );
    expect(text).toContain(`\`mcp__${INSTANCE.plugin}__server_search\``);
    expect((await stateOf(plugin)).claims.sessionStart).toBeDefined();
  });

  it("does nothing while another hook holds the session's lock", async () => {
    plugin = await tempPlugin();
    await mkdir(plugin.stateDir, { recursive: true });
    await writeFile(join(plugin.stateDir, `${SESSION_ID}.lock`), 'other');
    expect(await start()).toBeNull();
  });
});
