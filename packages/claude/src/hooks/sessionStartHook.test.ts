import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { filled } from '../test/filled.js';
import { hookInputs, SESSION_ID, stdinOf } from '../test/hookInputs.js';
import {
  hookRun,
  INSTANCE,
  stateOf,
  type TempPlugin,
  tempPlugin,
  VERSION,
  writeNewStateOf,
} from '../test/hookPlugin.js';
import type { HookFetch } from './context.js';
import type { HookOutput } from './output.js';
import { runHook } from './run.js';
import { quote, TEMPLATES } from './text.js';
import { toolPrefixes } from './toolNames.js';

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

const { local: LOCAL, connector: CONNECTOR } = toolPrefixes(INSTANCE.plugin);
const name = INSTANCE.displayName;

/** The grounding: the corpus note, naming this search tool, and the thread id. */
const grounding = (search = `${LOCAL}server_search`): string[] => [
  filled(TEMPLATES.corpus, {
    name,
    search: `\`${search}\``,
    description: quote(INSTANCE.description),
  }),
  filled(TEMPLATES.thread, { thread: SESSION_ID }),
];

/** The note on {@link outdated}'s server version. */
const RANGE = filled(TEMPLATES.serverRange, {
  name,
  server: '3.19.0',
  range: INSTANCE.serverRange,
});

/** The notes, as one text. */
const together = (...notes: string[]): string => notes.join('\n\n');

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
    const update = filled(TEMPLATES.updateLocal, {
      plugin: INSTANCE.plugin,
      installed: VERSION,
      served: '0.2.0+99999999',
      name,
    });
    expect(text).toBe(together(...grounding(), RANGE, update));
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
      expect(text).toBe(together(...grounding()));
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('grounds without status notes when the instance is unreachable', async () => {
    expect(contextOf(await start())).toBe(together(...grounding()));
  });

  it('gives no update notice when its manifest has no version', async () => {
    plugin = await tempPlugin({ manifest: null });
    const text = contextOf(
      await start(hookInputs.sessionStart, { fetch: outdated }),
    );
    expect(text).toBe(together(...grounding(), RANGE));
  });

  it("names the connector's search tool in a cloud session that has seen it", async () => {
    plugin = await tempPlugin();
    await writeNewStateOf(plugin, { ownNameSeen: true });
    const text = contextOf(
      await start(hookInputs.sessionStart, {
        env: { CLAUDE_CODE_REMOTE: 'true' },
      }),
    );
    expect(text).toBe(together(...grounding(`${CONNECTOR}server_search`)));
    expect((await stateOf(plugin)).claims.sessionStart).toBeDefined();
  });

  it("does nothing while another hook holds the session's lock", async () => {
    plugin = await tempPlugin();
    await mkdir(plugin.stateDir, { recursive: true });
    await writeFile(join(plugin.stateDir, `${SESSION_ID}.lock`), 'other');
    expect(await start()).toBeNull();
  });
});
