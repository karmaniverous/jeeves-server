import { afterEach, describe, expect, it } from 'vitest';

import { adminRun, type TempAdmin, tempAdmin } from '../test/adminPlugin.js';
import { hookInputs, stdinOf } from '../test/hookInputs.js';
import { eventArgument, hookEntries } from '../test/hooksFile.js';
import { ASK_TIMEOUT_MS } from './copies.js';
import { INSTALL_TIMEOUT_MS } from './install.js';
import { ADMIN_HOOKS, runAdminHook } from './run.js';

const entries = await hookEntries('jeeves-admin');

describe("jeeves-admin's hooks.json", () => {
  it('runs each event admin.mjs knows, and no other', () => {
    expect(
      entries.map((entry) => eventArgument(entry, 'admin')).sort(),
    ).toEqual(Object.keys(ADMIN_HOOKS).sort());
  });

  it('leaves the start hook time to report a slow install', () => {
    const start = entries.find(({ event }) => event === 'SessionStart');
    expect(start?.timeout).toBe(240);
    // Beside the wait for the hooks' own Node, 45 seconds at most.
    expect(45_000 + INSTALL_TIMEOUT_MS + 2 * ASK_TIMEOUT_MS).toBeLessThan(
      240_000,
    );
    expect(start?.async).toBeUndefined();
  });

  it.each([
    ['Bash', true],
    ['PowerShell', true],
    ['BashOutput', false],
    ['Read', false],
  ])('guards %s: %s', (tool, guarded) => {
    const guard = entries.find(({ event }) => event === 'PreToolUse');
    expect(new RegExp(guard?.matcher ?? '').test(tool)).toBe(guarded);
  });
});

describe('runAdminHook fails open', () => {
  let admin: TempAdmin | undefined;
  afterEach(() => admin?.remove());

  it.each([
    ['an unknown event', 'stop', stdinOf(hookInputs.sessionStart)],
    ['a name every object has', 'toString', stdinOf(hookInputs.sessionStart)],
    ['no event', undefined, stdinOf(hookInputs.sessionStart)],
    ['input it cannot read', 'session-start', '{'],
  ])('on %s', async (_case, event, stdin) => {
    admin = await tempAdmin();
    expect(await runAdminHook(event, adminRun(admin, stdin))).toBeNull();
  });

  it('on a missing instance file, and on an error', async () => {
    admin = await tempAdmin();
    const stdin = stdinOf(hookInputs.sessionStart);
    expect(
      await runAdminHook(
        'session-start',
        adminRun(admin, stdin, { hooksDir: admin.root }),
      ),
    ).toBeNull();
    expect(
      await runAdminHook(
        'session-start',
        adminRun(admin, stdin, {
          env: { CLAUDE_CODE_REMOTE: 'true' },
          install: () => Promise.reject(new Error('broken')),
        }),
      ),
    ).toBeNull();
  });
});
