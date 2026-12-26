import {
  chmod,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ADMIN,
  installCopy,
  startNote,
  type TempAdmin,
  tempAdmin,
} from '../test/adminPlugin.js';
import { hookInputs } from '../test/hookInputs.js';
import type { AdminRun } from './run.js';

const VERSION = ADMIN.tools.version;

let admin: TempAdmin;
beforeEach(async () => {
  admin = await tempAdmin();
});
afterEach(() => admin.remove());

/** What the start hook tells Claude, or `null` when it says nothing. */
const start = (
  overrides?: Partial<AdminRun>,
  input?: object,
): Promise<string | null> => startNote(admin, overrides, input);

/** How the note begins where this version is ready. */
const READY = /^jeeves-tools 0\.13\.0 is installed here and ready to use/;
const ASKED = 'asks which jeeves-tools version is ready';

/** The prefix a test installs copies under. */
const prefix = (name: string): string => join(admin.root, name);

// The copies are links, which Windows runners can't make; the Windows layout
// has its own tests in copies.test.ts.
describe.skipIf(process.platform === 'win32')('in a cloud session', () => {
  const cloud = (path: string): Partial<AdminRun> => ({
    env: { CLAUDE_CODE_REMOTE: 'true', PATH: path },
  });

  it.each([
    ['starts', hookInputs.sessionStart],
    ['is cleared', { ...hookInputs.sessionStart, source: 'clear' }],
    ['resumes', hookInputs.sessionResume],
    ['is compacted', hookInputs.sessionCompact],
  ])(
    "says the plugin's version is ready where it is there, when a session %s",
    async (_case, input) => {
      const install = vi.fn(() => Promise.resolve(null));
      const path = await installCopy(prefix('a'), VERSION);
      const said = await start({ ...cloud(path), install }, input);
      expect(said).toMatch(READY);
      expect(said).toContain(ASKED);
      expect(said).toContain('--use-device-code');
      expect(install).not.toHaveBeenCalled();
    },
  );

  it('says nothing on compaction where another version comes first', async () => {
    const old = await installCopy(prefix('old'), '0.12.0');
    const right = await installCopy(prefix('right'), VERSION);
    expect(
      await start(cloud(`${old}:${right}`), hookInputs.sessionCompact),
    ).toBeNull();
  });

  it.each([
    ['none is there', null],
    ['another version is there', '0.12.0'],
  ])('installs the package file when %s', async (_case, there) => {
    if (there !== null) await installCopy(prefix('old'), there);
    const bin = join(prefix('new'), 'bin');
    const install = vi.fn(async () => {
      await installCopy(prefix('new'), VERSION);
      return null;
    });
    const path = [bin, join(prefix('old'), 'bin')].join(':');
    const run = cloud(path);
    const said = await start({ ...run, install });
    expect(install).toHaveBeenCalledExactlyOnceWith(admin.tgz, run.env);
    expect(said).toMatch(READY);
    expect(said).toContain('--use-device-code');
  });

  it('installs again on resume, and does nothing on compaction', async () => {
    const install = vi.fn(() => Promise.resolve('no'));
    await start({ ...cloud('/none'), install }, hookInputs.sessionResume);
    expect(install).toHaveBeenCalledOnce();
    expect(
      await start({ ...cloud('/none'), install }, hookInputs.sessionCompact),
    ).toBeNull();
    expect(install).toHaveBeenCalledOnce();
  });

  it("says why the install failed, with npm's last lines", async () => {
    const said = await start({
      ...cloud('/none'),
      install: () => Promise.resolve('npm error code E403'),
    });
    expect(said).toMatch(
      /^jeeves-tools 0\.13\.0 isn't ready in this cloud session\./,
    );
    expect(said).toContain(ASKED);
    expect(said).toContain('npm error code E403');
    expect(said).toContain(`npm install -g "${admin.tgz}"`);
  });

  it('says when the installed version is not the one that runs', async () => {
    const old = await installCopy(prefix('old'), '0.12.0');
    const install = () => Promise.resolve(null);
    expect(await start({ ...cloud(old), install })).toContain(
      `is another copy, \`${old}/jeeves-tools\` (version 0.12.0)`,
    );
    expect(await start({ ...cloud('/none'), install })).toContain(
      'is not on `PATH`',
    );
  });

  it('names the copy that is there when it could not install its own', async () => {
    const old = await installCopy(prefix('old'), '0.12.0');
    const there = `command here is \`${old}/jeeves-tools\` (version 0.12.0)`;
    const install = () => Promise.resolve('npm error code E403');
    expect(await start({ ...cloud(old), install })).toContain(there);
    expect(
      await start({ ...cloud(old), install, nodeVersion: 'v22.24.0' }),
    ).toContain(there);
  });

  it('names no copy that a failed install took away', async () => {
    const old = await installCopy(prefix('old'), '0.12.0');
    const install = async () => {
      await rm(prefix('old'), { recursive: true });
      return 'npm was stopped';
    };
    expect(await start({ ...cloud(old), install })).not.toContain(old);
  });

  it("doesn't call its version ready on too old a Node", async () => {
    const run = {
      ...cloud(await installCopy(prefix('a'), VERSION)),
      nodeVersion: 'v22.24.0',
    };
    expect(await start(run)).toMatch(/isn't ready in this cloud session/);
    expect(await start(run, hookInputs.sessionCompact)).toBeNull();
  });

  it("makes the command run on the hooks' own Node, there already or just installed", async () => {
    const node = '/home/ann/.cache/jeeves/node/bin/node';
    const own = (path: string): Partial<AdminRun> => ({
      env: { ...cloud(path).env, JEEVES_HOOKS_NODE: node },
    });
    const first = async (bin: string): Promise<string | undefined> =>
      (await readFile(join(bin, 'jeeves-tools'), 'utf8')).split('\n')[0];
    const there = await installCopy(prefix('a'), VERSION);
    expect(await start(own(there))).toMatch(READY);
    expect(await first(there)).toBe(`#!/usr/bin/env -S ${node}`);

    const bin = join(prefix('new'), 'bin');
    const install = async () => {
      await installCopy(prefix('new'), VERSION);
      return null;
    };
    expect(await start({ ...own(bin), install })).toMatch(READY);
    expect(await first(bin)).toBe(`#!/usr/bin/env -S ${node}`);
  });

  it("says so when the command can't be made to run on it", async () => {
    const bin = await installCopy(prefix('a'), VERSION);
    await writeFile(join(bin, 'jeeves-tools'), '#!/bin/sh\n');
    const said = await start({
      env: { ...cloud(bin).env, JEEVES_HOOKS_NODE: '/own/node' },
    });
    expect(said).toMatch(/^jeeves-tools 0\.13\.0 isn't ready/);
    expect(said).toContain("doesn't start node");
    expect(said).toContain('env -S /own/node |');
  });

  it('installs nothing on too old a Node, and tells Claude alone', async () => {
    const install = vi.fn(() => Promise.resolve(null));
    const said = await start({
      ...cloud('/none'),
      install,
      nodeVersion: 'v24.22.1',
    });
    expect(install).not.toHaveBeenCalled();
    expect(said).toMatch(
      /^Tell the user, once: jeeves-tools 0\.13\.0, .* isn't ready in this cloud/,
    );
    expect(said).not.toContain('command here is');
    expect(said).toContain('needs Node 24.22.2 or later');
    expect(said).toContain('`node` here is v24.22.1');
    expect(said).toContain(ASKED);
    expect(said).toContain('a Node of its own (no reason was given)');
  });
});

// As above: the copies are links.
describe.skipIf(process.platform === 'win32')("on a person's computer", () => {
  const local = (...path: string[]): Partial<AdminRun> => ({
    env: { PATH: path.join(':') },
  });

  it("says one copy, of the plugin's version, is ready", async () => {
    const bin = await installCopy(prefix('a'), VERSION);
    const said = await start(local(bin, bin));
    expect(said).toMatch(READY);
    expect(said).not.toContain('aws sso login');
    expect(said).toContain(ASKED);
    expect(said).not.toContain('Tell the user');
  });

  it('gives the command that installs a missing one, and runs nothing', async () => {
    const install = vi.fn(() => Promise.resolve(null));
    const said = await start({ ...local('/none'), install });
    expect(said).toContain(
      `jeeves-tools 0.13.0 wasn't found. To install it: \`npm install -g "${admin.tgz}"\``,
    );
    expect(said).not.toContain('install that Node first');
    expect(install).not.toHaveBeenCalled();
  });

  it('replaces another version under its own prefix', async () => {
    const bin = await installCopy(prefix('a b'), '0.12.0');
    expect(await start(local(bin))).toContain(
      `\`${bin}/jeeves-tools\` is version 0.12.0. To replace it with 0.13.0: \`npm install -g --prefix "${prefix('a b')}" "${admin.tgz}"\``,
    );
  });

  it('lists each further copy, with the command that removes it', async () => {
    const first = await installCopy(prefix('a'), VERSION);
    const second = await installCopy(prefix('b'), '0.12.0');
    const said = await start(local(first, second));
    expect(said).toMatch(READY);
    expect(said).not.toContain('To replace it');
    expect(said).toContain(
      `\`${second}/jeeves-tools\` (version 0.12.0) isn't needed`,
    );
    expect(said).toContain(
      `\`npm uninstall -g --prefix "${prefix('b')}" "@karmaniverous/jeeves-tools"\``,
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
    const said = await start(local(first, await shim('b', '0.12.0')));
    expect(said).toContain('remove it the way it was installed');
    expect(said).not.toContain('npm uninstall');
  });

  it("keeps the copy of the plugin's version when another comes first", async () => {
    const good = await installCopy(prefix('good'), VERSION);
    const said = await start(local(await shim('first', '0.12.0'), good));
    expect(said).toContain(
      `\`${prefix('first')}/jeeves-tools\` (version 0.12.0) isn't needed`,
    );
    expect(said).not.toContain(good);
    expect(said).not.toContain('`npm ');
  });

  it('removes an older copy rather than replace it beside a right one', async () => {
    const old = await installCopy(prefix('old'), '0.12.0');
    const good = await installCopy(prefix('good'), VERSION);
    const said = await start(local(old, good));
    expect(said).toMatch(
      /^jeeves-tools 0\.13\.0, .* isn't ready on this computer/,
    );
    expect(said).toContain(
      `command here is \`${old}/jeeves-tools\` (version 0.12.0)`,
    );
    expect(said).toContain(`npm uninstall -g --prefix "${prefix('old')}"`);
    expect(said).not.toContain('npm install');
    expect(said).not.toContain(good);
  });

  it("has the first removed before it installs, when npm can't replace it", async () => {
    const said = await start(local(await shim('only', '0.12.0')));
    expect(said).toMatch(
      /remove it the way it was installed[\s\S]*jeeves-tools 0\.13\.0 wasn't found\. To install it: `npm install -g "/,
    );
  });

  it('reports a copy whose version it cannot read', async () => {
    const bin = await installCopy(prefix('a'), VERSION);
    await mkdir(prefix('odd'));
    await writeFile(join(prefix('odd'), 'jeeves-tools'), '#!/bin/sh\n');
    await chmod(join(prefix('odd'), 'jeeves-tools'), 0o755);
    expect(await start(local(bin, prefix('odd')))).toContain(
      '(a version that could not be read)',
    );
  });

  it.each([
    ['its version is missing', false],
    ['its version is there', true],
  ])(
    'names the Node to install, when it is too old and %s',
    async (_, there) => {
      const path = there ? await installCopy(prefix('a'), VERSION) : '/none';
      const said = await start({ ...local(path), nodeVersion: 'v22.24.0' });
      expect(said).toContain(
        'Node here is v22.24.0, and jeeves-tools needs 24.22.2',
      );
      expect(said).not.toMatch(READY);
    },
  );
});
