import { execFileSync } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useInSession } from './sessionNode.js';

let dir: string;
beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), "jeeves session's-")));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

/** Writes a command that prints its own path. */
const command = async (...path: string[]): Promise<string> => {
  const file = join(dir, ...path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, '#!/bin/sh\necho "$0"\n');
  await chmod(file, 0o755);
  return file;
};

/** Puts a Node in the hooks' place: a link to the image's, or a download. */
const ownNode = async (from: 'image' | 'download'): Promise<string> => {
  if (from === 'download') return command('own', 'bin', 'node');
  const node = join(dir, 'own', 'bin', 'node');
  await mkdir(dirname(node), { recursive: true });
  await symlink(await command('image', 'bin', 'node'), node);
  for (const tool of ['npm', 'npx']) await command('image', 'bin', tool);
  return node;
};

/** What the session's start leaves for the shell. */
const envFile = (): string => join(dir, 'env.sh');

/** Makes a Node the session's, whose own was in `old/bin`. */
const use = (node: string, file = envFile()): Promise<void> =>
  useInSession(node, join(dir, 'old', 'bin', 'node'), {
    CLAUDE_ENV_FILE: file,
  });

/** The npm settings beside a Node. */
const settings = (folder: string): Promise<string> =>
  readFile(join(dir, folder, 'etc', 'npmrc'), 'utf8');

// Cloud sessions run on Linux; Windows has neither the links nor the shell.
describe.skipIf(process.platform === 'win32')('useInSession', () => {
  it("puts the Node first on the shell's PATH, once however many hooks do", async () => {
    const old = dirname(await command('old', 'bin', 'node'));
    const node = await ownNode('image');
    await use(node);
    await use(node);
    const shell = (script: string): string =>
      execFileSync('/bin/sh', ['-c', `. "$1"; ${script}`, 'sh', envFile()], {
        env: { PATH: `${old}:/usr/bin:/bin` },
        encoding: 'utf8',
      }).trim();
    expect(shell('command -v node')).toBe(node);
    expect(shell('echo "$PATH"')).toBe(`${dirname(node)}:${old}:/usr/bin:/bin`);
  });

  it('keeps what an earlier hook left for the shell', async () => {
    await writeFile(envFile(), 'export THEIRS=1\n');
    await use(await ownNode('download'));
    expect(await readFile(envFile(), 'utf8')).toMatch(
      /^export THEIRS=1\ncase /,
    );
  });

  it("brings the tools the image's Node has", async () => {
    const node = await ownNode('image');
    await use(node);
    expect((await readdir(dirname(node))).sort()).toEqual([
      'node',
      'npm',
      'npx',
    ]);
    expect(await readlink(join(dirname(node), 'npm'))).toBe(
      join(dir, 'image', 'bin', 'npm'),
    );
  });

  it.each([
    ['image', 'image'],
    ['download', 'own'],
  ] as const)(
    "keeps npm's global folder and settings with the Node from the %s",
    async (from, folder) => {
      await mkdir(join(dir, 'old', 'etc'), { recursive: true });
      await writeFile(join(dir, 'old', 'etc', 'npmrc'), 'fund=false\n');
      const node = await ownNode(from);
      await use(node);
      const written = `prefix=${join(dir, 'old')}\nfund=false\n`;
      expect(await settings(folder)).toBe(written);
      // Later starts leave what the session has set since.
      await writeFile(join(dir, folder, 'etc', 'npmrc'), 'prefix=/theirs\n');
      await use(node);
      expect(await settings(folder)).toBe('prefix=/theirs\n');
    },
  );

  it("switches the Node when npm's settings can't be written", async () => {
    const node = await ownNode('image');
    // A file where the folder should be.
    await writeFile(join(dir, 'image', 'etc'), '');
    await use(node);
    expect(await readFile(envFile(), 'utf8')).toContain('export PATH=');
  });

  it('does nothing without a file for the shell', async () => {
    const node = await ownNode('image');
    await use(node, '');
    expect(await readdir(dirname(node))).toEqual(['node']);
  });
});
