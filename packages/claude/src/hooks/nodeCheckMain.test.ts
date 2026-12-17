import { afterEach, describe, expect, it, vi } from 'vitest';

import { hookInputs, stdinOf } from '../test/hookInputs.js';
import type * as NodeVersion from './nodeVersion.js';
import type { HookOutput } from './output.js';

/** The hook the script hands to `runStdio`. */
const handed = vi.hoisted(() => ({
  hook: undefined as
    ((stdin: string) => Promise<HookOutput | null>) | undefined,
}));

vi.mock('./stdio.js', () => ({
  runStdio: (
    _stdin: unknown,
    _stdout: unknown,
    hook: (stdin: string) => Promise<HookOutput | null>,
  ) => {
    handed.hook = hook;
    return Promise.resolve();
  },
}));

vi.mock('./nodeVersion.js', async (original) => {
  const actual = await original<typeof NodeVersion>();
  return {
    ...actual,
    nodeCheck: (
      _version: string,
      stdin: string,
      env: Record<string, string | undefined>,
    ) => actual.nodeCheck('v22.11.0', stdin, env),
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the Node check's script", () => {
  it("reads the process's environment, so a cloud session gets Claude's note alone", async () => {
    vi.stubEnv('CLAUDE_CODE_REMOTE', 'true');
    await import('./nodeCheckMain.js');
    const output = await handed.hook?.(stdinOf(hookInputs.sessionStart));
    expect(output).not.toBeNull();
    expect(output?.systemMessage).toBeUndefined();
  });
});
