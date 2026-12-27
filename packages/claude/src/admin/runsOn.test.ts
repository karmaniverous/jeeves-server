import { execFileSync } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { runOn, runOnCommand } from './runsOn.js';

// Only cloud sessions, on Linux, use it; Windows runs no first lines.
describe.skipIf(process.platform === 'win32')('runOn', () => {
  let dir: string;
  let script: string;
  let command: string;
  let node: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'jeeves-runs-on-'));
    script = join(dir, 'lib', 'index.js');
    command = join(dir, 'bin', 'jeeves-tools');
    node = join(dir, 'own', 'node');
    for (const path of [script, command, node])
      await mkdir(dirname(path), { recursive: true });
    await write('#!/usr/bin/env -S node --no-warnings');
    await symlink(script, command);
    await writeFile(node, '#!/bin/sh\necho "own $1"\n', { mode: 0o755 });
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const write = async (first: string): Promise<void> => {
    await writeFile(script, `${first}\nconsole.log('env node');\n`);
    await chmod(script, 0o755);
  };
  const run = (): string => execFileSync(command, { encoding: 'utf8' }).trim();

  it("runs npm's command on that Node, its options kept, and again on another", async () => {
    expect(await runOn(command, node)).toBeNull();
    expect(run()).toBe('own --no-warnings');
    const other = join(dir, 'other', 'node');
    await mkdir(dirname(other));
    await writeFile(other, '#!/bin/sh\necho other\n', { mode: 0o755 });
    expect(await runOn(command, other)).toBeNull();
    expect(run()).toBe('other');
    expect(await readdir(dirname(script))).toEqual(['index.js']);
  });

  it('takes a first line without options', async () => {
    await write('#!/usr/bin/env node');
    expect(await runOn(command, node)).toBeNull();
    expect(run()).toBe(`own ${command}`);
  });

  it('gives a shell command that does the same', () => {
    const env = { PATH: `${dirname(command)}:${process.env.PATH ?? ''}` };
    execFileSync('sh', ['-c', runOnCommand(node)], { env });
    expect(run()).toBe('own --no-warnings');
  });

  it.each([
    ['a command of another kind', '#!/bin/sh', "doesn't start node"],
    ['a Node named otherwise', '#!/usr/bin/env nodejs', "doesn't start node"],
  ])('leaves %s alone, and says so', async (_case, first, why) => {
    await write(first);
    const before = await readFile(script, 'utf8');
    expect(await runOn(command, node)).toContain(why);
    expect(await readFile(script, 'utf8')).toBe(before);
  });

  it("says why when it can't", async () => {
    expect(await runOn(join(dir, 'none'), node)).toContain('ENOENT');
    expect(await runOn(command, '/a b/node')).toContain("can't go in");
  });
});
