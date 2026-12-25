import { chmod, mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { installCopy, type TempAdmin, tempAdmin } from '../test/adminPlugin.js';
import { findCopies } from './copies.js';

let temp: TempAdmin;
beforeAll(async () => {
  temp = await tempAdmin();
});
afterAll(() => temp.remove());

/** A folder with a `jeeves-tools` of no package. */
const script = async (name: string, mode: number): Promise<string> => {
  const dir = join(temp.root, name);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'jeeves-tools'), '#!/bin/sh\n');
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
    const alias = join(temp.root, 'alias');
    await mkdir(alias);
    await symlink(join(bin, 'jeeves-tools'), join(alias, 'jeeves-tools'));
    const copies = await findCopies([bin, alias, bin].join(':'), 'linux');
    expect(copies).toEqual([
      { path: join(bin, 'jeeves-tools'), version: '0.13.0', prefix },
    ]);
    // Reached by the other folder first, it is under no prefix npm knows.
    expect((await findCopies(alias, 'linux'))[0]).toMatchObject({
      version: '0.13.0',
      prefix: null,
    });
  });

  it("reports a command whose package can't be told, and passes over a file that can't run", async () => {
    const strange = await script('strange', 0o755);
    const plain = await script('plain', 0o644);
    await mkdir(join(temp.root, 'folder', 'jeeves-tools'), { recursive: true });
    const folder = join(temp.root, 'folder');
    expect(
      await findCopies([plain, folder, strange].join(':'), 'linux'),
    ).toEqual([
      { path: join(strange, 'jeeves-tools'), version: null, prefix: null },
    ]);
  });

  it('ignores empty and relative entries', async () => {
    expect(await findCopies(':bin:.', 'linux')).toEqual([]);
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
