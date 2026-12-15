import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { stateFileSchema } from '../contracts/stateFile.js';
import { hookInputs, SESSION_ID, stdinOf } from '../test/hookInputs.js';
import { type TempPlugin, tempPlugin, VERSION } from '../test/hookPlugin.js';
import type { HookRun } from './context.js';
import { HOOKS, runHook } from './run.js';

let plugin: TempPlugin | undefined;
afterEach(async () => {
  await plugin?.remove();
  plugin = undefined;
});

const T0 = new Date('2026-12-15T01:00:00.000Z');
const T1 = new Date('2026-12-15T02:00:00.000Z');

/** A run of the temporary plugin's hook. */
const run = (
  p: TempPlugin,
  stdin: string,
  overrides: Partial<HookRun> = {},
): HookRun => ({
  stdin,
  env: {},
  hooksDir: p.hooksDir,
  home: p.home,
  now: () => T0,
  nodeVersion: 'v24.22.2',
  ...overrides,
});

/** The session's state file, parsed. */
const stateOf = async (p: TempPlugin) =>
  stateFileSchema.parse(
    JSON.parse(await readFile(join(p.stateDir, `${SESSION_ID}.json`), 'utf8')),
  );

describe('runHook: session-start', () => {
  it("creates the session's state and claims it for this copy", async () => {
    plugin = await tempPlugin();
    expect(
      await runHook(
        'session-start',
        run(plugin, stdinOf(hookInputs.sessionStart)),
      ),
    ).toBeNull();
    expect(await stateOf(plugin)).toMatchObject({
      sessionId: SESSION_ID,
      cwd: '/home/ann/work',
      share: false,
      createdAt: T0.toISOString(),
      claims: { sessionStart: { version: VERSION, at: T0.toISOString() } },
    });
  });

  it('keeps the first claim when a second copy starts', async () => {
    plugin = await tempPlugin();
    await runHook(
      'session-start',
      run(plugin, stdinOf(hookInputs.sessionStart)),
    );
    await runHook(
      'session-start',
      run(plugin, stdinOf(hookInputs.sessionStart), { now: () => T1 }),
    );
    const state = await stateOf(plugin);
    expect(state.claims.sessionStart?.at).toBe(T0.toISOString());
    expect(state.updatedAt).toBe(T0.toISOString());
  });

  it('creates the state on compaction, recording the cwd, without a claim', async () => {
    plugin = await tempPlugin();
    await runHook(
      'session-start',
      run(plugin, stdinOf(hookInputs.sessionCompact)),
    );
    const state = await stateOf(plugin);
    expect(state.cwd).toBe('/home/ann/work');
    expect(state.claims).toEqual({});
  });

  it('claims under "unknown" when the manifest has no version', async () => {
    plugin = await tempPlugin({ manifest: null });
    await runHook(
      'session-start',
      run(plugin, stdinOf(hookInputs.sessionStart)),
    );
    expect((await stateOf(plugin)).claims.sessionStart?.version).toBe(
      'unknown',
    );
  });

  it('keeps the state under CLAUDE_CONFIG_DIR when that is set', async () => {
    plugin = await tempPlugin();
    const config = join(plugin.home, 'config');
    await runHook(
      'session-start',
      run(plugin, stdinOf(hookInputs.sessionStart), {
        env: { CLAUDE_CONFIG_DIR: config },
      }),
    );
    expect(
      JSON.parse(
        await readFile(
          join(config, 'jeeves', 'jeeves-example-com', `${SESSION_ID}.json`),
          'utf8',
        ),
      ),
    ).toMatchObject({ sessionId: SESSION_ID });
  });
});

describe('runHook: failing open', () => {
  it.each([
    ['an unknown event', 'no-such-hook', {}],
    ['no event', undefined, {}],
    ['an inherited property name', 'toString', {}],
    [
      'a Node older than the hooks need',
      'session-start',
      { nodeVersion: 'v22.11.0' },
    ],
    ['input that is not a hook input', 'session-start', { stdin: '{}' }],
  ])('does nothing for %s', async (_, event, overrides) => {
    plugin = await tempPlugin();
    expect(
      await runHook(
        event,
        run(plugin, stdinOf(hookInputs.sessionStart), overrides),
      ),
    ).toBeNull();
    await expect(stateOf(plugin)).rejects.toThrow(/ENOENT/);
  });

  it('does nothing without a valid instance file', async () => {
    plugin = await tempPlugin({ instance: null });
    expect(
      await runHook(
        'session-start',
        run(plugin, stdinOf(hookInputs.sessionStart)),
      ),
    ).toBeNull();
  });

  it('leaves an unreadable state file alone and writes nothing', async () => {
    plugin = await tempPlugin();
    await mkdir(plugin.stateDir, { recursive: true });
    const file = join(plugin.stateDir, `${SESSION_ID}.json`);
    await writeFile(file, 'corrupt');
    expect(
      await runHook(
        'session-start',
        run(plugin, stdinOf(hookInputs.sessionStart)),
      ),
    ).toBeNull();
    expect(await readFile(file, 'utf8')).toBe('corrupt');
  });

  it('uses the real clock, Node and home by default', async () => {
    plugin = await tempPlugin();
    const before = Date.now();
    await runHook('session-start', {
      stdin: stdinOf(hookInputs.sessionStart),
      env: { CLAUDE_CONFIG_DIR: join(plugin.home, '.claude') },
      hooksDir: plugin.hooksDir,
    });
    expect(
      Date.parse((await stateOf(plugin)).createdAt),
    ).toBeGreaterThanOrEqual(before);
  });
});

describe('HOOKS', () => {
  it('names each hook hooks.json runs', async () => {
    const hooksJson = JSON.parse(
      await readFile(
        new URL('../../plugin/instance/hooks/hooks.json', import.meta.url),
        'utf8',
      ),
    ) as { hooks: Record<string, { hooks: { command: string }[] }[]> };
    const events = Object.values(hooksJson.hooks)
      .flat()
      .flatMap((group) => group.hooks)
      .map((hook) => /jeeves\.mjs" (\S+)$/.exec(hook.command)?.[1])
      .filter((event) => event !== undefined);
    expect(events.sort()).toEqual(Object.keys(HOOKS).sort());
  });
});
