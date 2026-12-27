import { chmod, mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  installCopy,
  startNote,
  type TempAdmin,
  tempAdmin,
} from '../test/adminPlugin.js';
import { filled } from '../test/filled.js';
import { hookInputs } from '../test/hookInputs.js';
import { copyThere, READY, said, VERSION } from '../test/startNotes.js';
import type { AdminRun } from './run.js';
import { ADMIN_TEMPLATES as T } from './text.js';

let admin: TempAdmin;
beforeEach(async () => {
  admin = await tempAdmin();
});
afterEach(() => admin.remove());

/** What the start hook tells Claude, or `null` when it says nothing. */
const start = (
  overrides: Partial<AdminRun>,
  input?: object,
): Promise<string | null> => startNote(admin, overrides, input);

/** The prefix a test installs copies under. */
const prefix = (name: string): string => join(admin.root, name);

// The copies are links, which Windows runners can't make, as in start.test.ts.
describe.skipIf(process.platform === 'win32')("on a person's computer", () => {
  const local = (...path: string[]): Partial<AdminRun> => ({
    env: { PATH: path.join(':') },
  });

  /** What there is to do: these findings, in this order. */
  const toDo = (state: string[], ...findings: string[]): string =>
    said(...state, filled(T.local, { findings: findings.join('\n') }));
  const NOT_READY = filled(T.notReadyLocal, { version: VERSION });

  const missing = (): string =>
    filled(T.copyMissing, {
      version: VERSION,
      command: `npm install -g "${admin.tgz}"`,
    });
  /** A copy to remove with npm, of the prefix with this name. */
  const extra = (name: string, version: string): string =>
    filled(T.copyExtra, {
      path: join(prefix(name), 'bin', 'jeeves-tools'),
      found: `version ${version}`,
      command: `npm uninstall -g --prefix "${prefix(name)}" "@karmaniverous/jeeves-tools"`,
    });
  /** A copy npm can't remove, in the folder with this name. */
  const extraManual = (name: string, found = 'version 0.12.0'): string =>
    filled(T.copyExtraManual, {
      path: join(prefix(name), 'jeeves-tools'),
      found,
    });

  it("says one copy, of the plugin's version, is ready", async () => {
    const bin = await installCopy(prefix('a'), VERSION);
    expect(await start(local(bin, bin))).toBe(said(READY));
    expect(await start(local(bin), hookInputs.sessionCompact)).toBe(
      said(READY),
    );
  });

  it('gives the command that installs a missing one, and runs nothing', async () => {
    const install = vi.fn(() => Promise.resolve(null));
    expect(await start({ ...local('/none'), install })).toBe(
      toDo([NOT_READY], missing()),
    );
    expect(install).not.toHaveBeenCalled();
  });

  it('replaces another version under its own prefix', async () => {
    const bin = await installCopy(prefix('a b'), '0.12.0');
    expect(await start(local(bin))).toBe(
      toDo(
        [NOT_READY, copyThere(bin, '0.12.0')],
        filled(T.copyOther, {
          path: `${bin}/jeeves-tools`,
          found: 'version 0.12.0',
          version: VERSION,
          command: `npm install -g --prefix "${prefix('a b')}" "${admin.tgz}"`,
        }),
      ),
    );
  });

  it('lists each further copy, with the command that removes it', async () => {
    const path = [
      await installCopy(prefix('a'), VERSION),
      await installCopy(prefix('b'), '0.12.0'),
      await installCopy(prefix('c'), '0.11.0'),
    ];
    expect(await start(local(...path))).toBe(
      toDo([READY], extra('b', '0.12.0'), extra('c', '0.11.0')),
    );
  });

  /** A folder with a `jeeves-tools` that leads to a package under no prefix. */
  const shim = async (name: string, version: string): Promise<string> => {
    await installCopy(prefix(`${name}-package`), version);
    const script =
      'lib/node_modules/@karmaniverous/jeeves-tools/dist/cli/jeeves-tools/index.js';
    await mkdir(prefix(name));
    await symlink(
      join(prefix(`${name}-package`), script),
      join(prefix(name), 'jeeves-tools'),
    );
    return prefix(name);
  };

  it('gives no command for a copy under no npm prefix', async () => {
    const first = await installCopy(prefix('a'), VERSION);
    expect(await start(local(first, await shim('b', '0.12.0')))).toBe(
      toDo([READY], extraManual('b')),
    );
  });

  it("keeps the copy of the plugin's version when another comes first", async () => {
    const good = await installCopy(prefix('good'), VERSION);
    const first = await shim('first', '0.12.0');
    expect(await start(local(first, good))).toBe(
      toDo([NOT_READY, copyThere(first, '0.12.0')], extraManual('first')),
    );
  });

  it('removes an older copy rather than replace it beside a right one', async () => {
    const old = await installCopy(prefix('old'), '0.12.0');
    const good = await installCopy(prefix('good'), VERSION);
    expect(await start(local(old, good))).toBe(
      toDo([NOT_READY, copyThere(old, '0.12.0')], extra('old', '0.12.0')),
    );
  });

  it("has the first removed before it installs, when npm can't replace it", async () => {
    const only = await shim('only', '0.12.0');
    expect(await start(local(only))).toBe(
      toDo(
        [NOT_READY, copyThere(only, '0.12.0')],
        extraManual('only'),
        missing(),
      ),
    );
  });

  it('reports a copy whose version it cannot read', async () => {
    const bin = await installCopy(prefix('a'), VERSION);
    await mkdir(prefix('odd'));
    await writeFile(join(prefix('odd'), 'jeeves-tools'), '#!/bin/sh\n');
    await chmod(join(prefix('odd'), 'jeeves-tools'), 0o755);
    expect(await start(local(bin, prefix('odd')))).toBe(
      toDo([READY], extraManual('odd', 'a version that could not be read')),
    );
  });

  it('names the Node to install first, when it is too old', async () => {
    const nodeVersion = 'v22.24.0';
    const node = filled(T.nodeLocal, { min: '24.22.2', version: nodeVersion });
    expect(await start({ ...local('/none'), nodeVersion })).toBe(
      toDo([NOT_READY], node, missing()),
    );
    const bin = await installCopy(prefix('a'), VERSION);
    expect(await start({ ...local(bin), nodeVersion })).toBe(
      toDo([NOT_READY, copyThere(bin, VERSION)], node),
    );
  });
});
