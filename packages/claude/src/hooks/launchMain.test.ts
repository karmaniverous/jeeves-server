import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Launched } from './launch.js';

const next = vi.hoisted(() => ({
  launched: undefined as Launched | undefined,
}));
vi.mock('./launch.js', () => ({
  launch: () => Promise.resolve(next.launched),
}));

let dir: string;
const { argv, exitCode } = process;
beforeEach(async () => {
  vi.resetModules();
  // The launcher looks beside itself, here in `src/hooks/`. The script is
  // named from there, so it can't be on another drive, as Windows' temp may be.
  const here = dirname(fileURLToPath(import.meta.url));
  const cache = join(here, '../../node_modules/.cache');
  await mkdir(cache, { recursive: true });
  dir = await mkdtemp(join(cache, 'launch-main-'));
  await writeFile(
    join(dir, 'script.mjs'),
    'globalThis.launchedAs = [process.argv.slice(1), process.env.JEEVES_TEST];',
  );
  process.argv = [
    'node',
    'launch.mjs',
    relative(here, join(dir, 'script')),
    'stop',
  ];
});
afterEach(async () => {
  process.argv = argv;
  process.exitCode = exitCode;
  delete process.env.JEEVES_TEST;
  Reflect.deleteProperty(globalThis, 'launchedAs');
  await rm(dir, { recursive: true, force: true });
});

const launchedAs = (): unknown => Reflect.get(globalThis, 'launchedAs');

describe("the launcher's script", () => {
  it('ends with the exit code of a script that ran elsewhere', async () => {
    next.launched = { ran: true, code: 3 };
    await import('./launchMain.js');
    const code = process.exitCode;
    process.exitCode = exitCode;
    expect(code).toBe(3);
    expect(launchedAs()).toBeUndefined();
  });

  it('runs a script left to it as if Node had started that one', async () => {
    next.launched = { ran: false, env: { JEEVES_TEST: 'why' } };
    await import('./launchMain.js');
    expect(launchedAs()).toEqual([[join(dir, 'script.mjs'), 'stop'], 'why']);
  });
});
