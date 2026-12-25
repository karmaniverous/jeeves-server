import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { packTgz } from '../generate/tgz.js';
import { utf8 } from '../generate/tree.js';
import { type TempAdmin, tempAdmin } from '../test/adminPlugin.js';
import { TOOLS_VERSION, toolsFiles } from '../test/tools.js';
import { findCopies } from './copies.js';
import { npmInstall } from './install.js';

let temp: TempAdmin;
beforeAll(async () => {
  temp = await tempAdmin();
});
afterAll(() => temp.remove());

/** An environment whose npm keeps everything in the temp folder, offline. */
const npmEnv = (prefix: string): Record<string, string | undefined> => ({
  ...process.env,
  NPM_CONFIG_PREFIX: prefix,
  npm_config_prefix: prefix,
  npm_config_cache: join(temp.root, 'npm-cache'),
  npm_config_offline: 'true',
  npm_config_update_notifier: 'false',
});

/** A folder with an `npm` that runs a shell script. */
const fakeNpm = async (name: string, script: string): Promise<string> => {
  const dir = join(temp.root, name);
  await mkdir(dir);
  await writeFile(join(dir, 'npm'), `#!/bin/sh\n${script}\n`);
  await chmod(join(dir, 'npm'), 0o755);
  return dir;
};

// The hook installs only in cloud sessions, which are Linux; `npm` on Windows
// is a `.cmd`, which can't be started without a shell.
describe.skipIf(process.platform === 'win32')('npmInstall', () => {
  it('installs the package file the plugin carries, with its command on PATH', async () => {
    const prefix = join(temp.root, 'prefix');
    expect(await npmInstall(temp.tgz, npmEnv(prefix))).toBeNull();
    expect(await findCopies(join(prefix, 'bin'), 'linux')).toEqual([
      {
        path: join(prefix, 'bin', 'jeeves-tools'),
        version: TOOLS_VERSION,
        prefix,
      },
    ]);
  }, 60_000);

  it('installs a package with a path too long for a plain tar header', async () => {
    const long = `${'folder/'.repeat(20)}café.js`;
    const file = join(temp.root, 'long.tgz');
    await writeFile(file, packTgz({ ...toolsFiles, [long]: utf8('kept') }));
    const prefix = join(temp.root, 'long');
    expect(await npmInstall(file, npmEnv(prefix))).toBeNull();
    expect(
      await readFile(
        join(
          prefix,
          'lib/node_modules/@karmaniverous/jeeves-tools',
          ...long.split('/'),
        ),
        'utf8',
      ),
    ).toBe('kept');
  }, 60_000);

  it("gives npm's last lines when it fails, without a stack trace", async () => {
    const dir = await fakeNpm(
      'failing',
      'for i in $(seq 30); do echo "line $i"; done; echo "npm error code E1" >&2; echo "npm error     at f (node:x:1:2)" >&2; exit 1',
    );
    const reason = await npmInstall(temp.tgz, {
      PATH: [dir, process.env.PATH].join(delimiter),
    });
    expect(reason?.split('\n')).toHaveLength(15);
    expect(reason).toMatch(/line 30\n+npm error code E1$/);
  });

  it("runs npm outside the session's folder, whose .npmrc is not ours", async () => {
    const dir = await fakeNpm('where', 'pwd; exit 1');
    const env = { PATH: [dir, process.env.PATH].join(delimiter) };
    expect(await npmInstall(temp.tgz, env)).toBe(dirname(temp.tgz));
  });

  it('says when npm was stopped, or is not there', async () => {
    const dir = await fakeNpm('slow', 'exec sleep 30');
    const env = { PATH: [dir, process.env.PATH].join(delimiter) };
    expect(await npmInstall(temp.tgz, env, 1000)).toBe(
      'npm was stopped after 1 seconds.',
    );
    expect(await npmInstall(temp.tgz, { PATH: '/none' })).toMatch(/ENOENT/);
  });
});
