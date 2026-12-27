import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  realpath,
  rm,
  stat,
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

/** Writes a command that prints what `node -v` does. */
const command = async (
  folder: string,
  name = 'node',
  version = 'v24.24.0',
): Promise<string> => {
  const file = join(dir, folder, 'bin', name);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `#!/bin/sh\necho ${version}\n`);
  await chmod(file, 0o755);
  return file;
};

/** Puts a Node in the hooks' place: a link to the image's, or a download. */
const ownNode = async (from: 'image' | 'download'): Promise<string> => {
  if (from === 'download') return command('own');
  const node = join(dir, 'own', 'bin', 'node');
  await mkdir(dirname(node), { recursive: true });
  await symlink(await command('image'), node);
  for (const tool of ['npm', 'npx', 'corepack']) await command('image', tool);
  return node;
};

/** What the session's start leaves for the shell. */
const envFile = (): string => join(dir, 'env.sh');

/** Makes a Node the session's, whose own was in `old/bin`. */
const use = (
  node: string,
  env: { CLAUDE_ENV_FILE?: string } = { CLAUDE_ENV_FILE: envFile() },
): Promise<void> =>
  useInSession(node, join(dir, 'old', 'bin', 'node'), '24.14.0', env);

/** What a shell with this `PATH` prints, after the lines of the start. */
const shell = (script: string, bin: string): string =>
  execFileSync('/bin/sh', ['-c', `. "$1"; ${script}`, 'sh', envFile()], {
    env: { PATH: `${bin}:/usr/bin:/bin` },
    encoding: 'utf8',
  }).trim();

/** The npm settings beside a Node. */
const settings = (folder: string): Promise<string> =>
  readFile(join(dir, folder, 'etc', 'npmrc'), 'utf8');

// Cloud sessions run on Linux; Windows has neither the links nor the shell.
describe.skipIf(process.platform === 'win32')('useInSession', () => {
  it("puts the Node first on the shell's PATH, once however many hooks do", async () => {
    const old = dirname(await command('old', 'node', 'v22.24.0'));
    const node = await ownNode('image');
    await use(node);
    await use(node);
    expect(shell('command -v node', old)).toBe(node);
    expect(shell('echo "$PATH"', old)).toBe(
      `${dirname(node)}:${old}:/usr/bin:/bin`,
    );
  });

  it.each([
    ['v24.9.0', true],
    ['v24.13.9', true],
    ['v24.14.0', false],
    ['v26.3.0', false],
  ])(
    'goes by the Node a command finds: from %s, switches: %s',
    async (version, switches) => {
      const node = await ownNode('image');
      await use(node);
      const theirs = await command('theirs', 'node', version);
      expect(shell('command -v node', dirname(theirs))).toBe(
        switches ? node : theirs,
      );
    },
  );

  it.each([
    ["doesn't run", 'exit 1'],
    ['is too old', 'echo v24.13.9'],
  ])('leaves the session alone when the Node %s', async (_case, does) => {
    const node = await ownNode('download');
    await writeFile(node, `#!/bin/sh\n${does}\n`);
    await use(node);
    expect(existsSync(envFile())).toBe(false);
  });

  it('keeps what an earlier hook left for the shell', async () => {
    await writeFile(envFile(), 'export THEIRS=1\n');
    await use(await ownNode('download'));
    expect(await readFile(envFile(), 'utf8')).toMatch(/^export THEIRS=1\nif /);
  });

  it("brings the tools the image's Node has", async () => {
    const node = await ownNode('image');
    await use(node);
    expect((await readdir(dirname(node))).sort()).toEqual([
      'corepack',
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
      await writeFile(join(dir, 'old', 'etc', 'npmrc'), 'fund=false\n', {
        mode: 0o600,
      });
      const node = await ownNode(from);
      await use(node);
      const written = `prefix=${join(dir, 'old')}\nfund=false\n`;
      expect(await settings(folder)).toBe(written);
      // They can hold a token.
      const { mode } = await stat(join(dir, folder, 'etc', 'npmrc'));
      expect(mode & 0o777).toBe(0o600);
      // Later starts leave what the session has set since.
      await writeFile(join(dir, folder, 'etc', 'npmrc'), 'prefix=/theirs\n');
      await use(node);
      expect(await settings(folder)).toBe('prefix=/theirs\n');
    },
  );

  it("keeps npm's global folder when there are no settings", async () => {
    await use(await ownNode('image'));
    expect(await settings('image')).toBe(`prefix=${join(dir, 'old')}\n`);
  });

  it("adds npm's global folder to settings that name none", async () => {
    const node = await ownNode('image');
    await mkdir(join(dir, 'image', 'etc'));
    const file = join(dir, 'image', 'etc', 'npmrc');
    await writeFile(file, 'audit=false\n', { mode: 0o600 });
    await use(node);
    expect(await settings('image')).toBe(
      `prefix=${join(dir, 'old')}\naudit=false\n`,
    );
    expect(await readdir(dirname(file))).toEqual(['npmrc']);
    // It can hold a token.
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it("switches the Node when npm's settings can't be written", async () => {
    const node = await ownNode('image');
    // A file where the folder should be.
    await writeFile(join(dir, 'image', 'etc'), '');
    await use(node);
    expect(await readFile(envFile(), 'utf8')).toContain('export PATH=');
  });

  it.each([[{}], [{ CLAUDE_ENV_FILE: '' }]])(
    'does nothing without a file for the shell: %j',
    async (env) => {
      const node = await ownNode('image');
      await use(node, env);
      expect(await readdir(dirname(node))).toEqual(['node']);
    },
  );
});
