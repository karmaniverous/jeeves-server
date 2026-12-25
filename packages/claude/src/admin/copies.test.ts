import { chmod, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { installCopy, type TempAdmin, tempAdmin } from '../test/adminPlugin.js';
import { findCopies } from './copies.js';

let temp: TempAdmin;
beforeAll(async () => {
  temp = await tempAdmin();
});
afterAll(() => temp.remove());

/** A folder with a `jeeves-tools` of no package. */
const script = async (
  name: string,
  mode: number,
  line = '',
): Promise<string> => {
  const dir = join(temp.root, name);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'jeeves-tools'), `#!/bin/sh\n${line}\n`);
  await chmod(join(dir, 'jeeves-tools'), mode);
  return dir;
};

// Windows runners can't make the links npm makes elsewhere.
describe.skipIf(process.platform === 'win32')('findCopies', () => {
  it('finds each copy in PATH order, with its version and prefix', async () => {
    const one = join(temp.root, 'one');
    const two = join(temp.root, 'two');
    const path = [
      await installCopy(two, '0.13.1'),
      join(temp.root, 'nothing'),
      await installCopy(one, '0.13.0'),
    ].join(':');
    expect(await findCopies(path, 'linux')).toEqual([
      { path: join(two, 'bin/jeeves-tools'), version: '0.13.1', prefix: two },
      { path: join(one, 'bin/jeeves-tools'), version: '0.13.0', prefix: one },
    ]);
  });

  it('counts a package that several folders lead to once', async () => {
    const prefix = join(temp.root, 'linked');
    const bin = await installCopy(prefix, '0.13.0');
    // Beside `lib`, but not the folder npm puts commands in.
    const alias = join(prefix, 'alias');
    await mkdir(alias);
    await symlink(join(bin, 'jeeves-tools'), join(alias, 'jeeves-tools'));
    const copies = await findCopies([bin, alias].join(':'), 'linux');
    expect(copies).toEqual([
      { path: join(bin, 'jeeves-tools'), version: '0.13.0', prefix },
    ]);
    // Reached by the other folder first, it is under no prefix npm knows.
    expect((await findCopies(alias, 'linux'))[0]).toMatchObject({
      version: '0.13.0',
      prefix: null,
    });
  });

  it('gives the version of what runs, not of the package beside it', async () => {
    const prefix = join(temp.root, 'both');
    const bin = await installCopy(prefix, '0.13.0');
    const other = await installCopy(join(temp.root, 'other'), '0.13.1');
    await rm(join(bin, 'jeeves-tools'));
    await symlink(join(other, 'jeeves-tools'), join(bin, 'jeeves-tools'));
    expect(await findCopies(bin, 'linux')).toMatchObject([
      { version: '0.13.1' },
    ]);
  });

  it("reports a command whose package can't be told, and passes over a file that can't run", async () => {
    const strange = await script('strange/bin', 0o755);
    const plain = await script('plain', 0o644);
    await mkdir(join(temp.root, 'folder', 'jeeves-tools'), { recursive: true });
    const folder = join(temp.root, 'folder');
    expect(
      await findCopies([plain, folder, strange].join(':'), 'linux'),
    ).toEqual([
      { path: join(strange, 'jeeves-tools'), version: null, prefix: null },
    ]);
  });

  it('asks a launcher that leads to no package for its version', async () => {
    const path = [
      await script('launcher', 0o755, 'test "$1" = --version && echo 0.13.0'),
      await script('failing', 0o755, 'echo 0.13.0; exit 1'),
      await script('chatty', 0o755, 'echo hello'),
    ].join(':');
    expect(
      (await findCopies(path, 'linux')).map(({ version }) => version),
    ).toEqual(['0.13.0', null, null]);
  });

  it('ignores empty and relative entries', async () => {
    const bin = await installCopy(join(temp.root, 'relative'), '0.13.0');
    expect(
      await findCopies(`:${relative(process.cwd(), bin)}`, 'linux'),
    ).toEqual([]);
  });
});

describe('findCopies on Windows', () => {
  it("reads the package beside npm's launcher", async () => {
    const prefix = join(temp.root, 'win one');
    const other = join(temp.root, 'win two');
    const path = [
      await installCopy(prefix, '0.13.0', true),
      await installCopy(other, '0.12.0', true),
      prefix,
    ].join(';');
    expect(await findCopies(path, 'win32')).toEqual([
      { path: join(prefix, 'jeeves-tools.cmd'), version: '0.13.0', prefix },
      {
        path: join(other, 'jeeves-tools.cmd'),
        version: '0.12.0',
        prefix: other,
      },
    ]);
  });
});
