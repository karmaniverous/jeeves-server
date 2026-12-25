import { chmod, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ADMIN,
  adminRun,
  installCopy,
  type TempAdmin,
  tempAdmin,
} from '../test/adminPlugin.js';
import { hookInputs, stdinOf } from '../test/hookInputs.js';
import { type AdminRun, runAdminHook } from './run.js';

const VERSION = ADMIN.tools.version;

let admin: TempAdmin;
beforeEach(async () => {
  admin = await tempAdmin();
});
afterEach(() => admin.remove());

/** What the start hook tells Claude, or `null` when it says nothing. */
const start = async (
  overrides: Partial<AdminRun> = {},
  input: object = hookInputs.sessionStart,
): Promise<string | null> => {
  const output = await runAdminHook(
    'session-start',
    adminRun(admin, stdinOf(input), overrides),
  );
  const said = output?.hookSpecificOutput?.additionalContext ?? null;
  // Every name in the templates was filled in.
  expect(said ?? '').not.toContain('{{');
  return said;
};

/** What a session with this version ready is told, and nothing else. */
const READY = /^jeeves-tools 0\.13\.0 is installed here and ready to use/;
const ASKED = 'asks which jeeves-tools version is ready';

/** The prefix a test installs copies under. */
const prefix = (name: string): string => join(admin.root, name);

/** An instance answering `/status` with this `claude.admin`. */
const serving = (served: unknown): Partial<AdminRun> => ({
  fetch: () =>
    Promise.resolve(
      Response.json({
        claude: {
          plugin: { name: 'jeeves-johngalt-id', version: '0.5.0+0' },
          admin: served,
        },
      }),
    ),
});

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
      /^jeeves-tools isn't ready in this cloud session\..*0\.13\.0/,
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

  it('installs nothing on too old a Node, and tells Claude alone', async () => {
    const install = vi.fn(() => Promise.resolve(null));
    const said = await start({
      ...cloud('/none'),
      install,
      nodeVersion: 'v24.22.1',
    });
    expect(install).not.toHaveBeenCalled();
    expect(said).toMatch(
      /^jeeves-tools isn't installed in this cloud session\./,
    );
    expect(said).toContain('carries version 0.13.0');
    expect(said).toContain('needs Node 24.22.2 or later');
    expect(said).toContain('`node` here is v24.22.1');
    expect(said).toContain(ASKED);
    expect(said).toContain('main thread of a claude.ai project');
  });
});

// As above: the copies are links.
describe.skipIf(process.platform === 'win32')("on a person's computer", () => {
  const local = (...path: string[]): Partial<AdminRun> => ({
    env: { PATH: path.join(':') },
  });

  it("says one copy, of the plugin's version, is ready", async () => {
    const bin = await installCopy(prefix('a'), VERSION);
    expect(await start(local(bin, bin))).toMatch(READY);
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

  it('names the Node to install first, when it is too old', async () => {
    expect(
      await start({ ...local('/none'), nodeVersion: 'v22.24.0' }),
    ).toContain('Node here is v22.24.0, and jeeves-tools needs 24.22.2');
  });
});

describe('the update check', () => {
  const installed = ADMIN.plugin.version;
  const same = { name: 'jeeves-admin', version: installed };

  /** The notes about the plugin's version alone. */
  const update = async (served: unknown): Promise<string | undefined> =>
    (await start(serving(served)))
      ?.split('\n\n')
      .find((note) => note.includes('serves another version'));

  it('names both versions and the Connect page', async () => {
    const note = await update({
      ...same,
      version: '0.14.0+99999999',
      tools: { version: '0.14.0', policyVersion: 1 },
    });
    expect(note).toContain(`(${installed} installed, 0.14.0+99999999 served)`);
    expect(note).toContain('(https://jeeves.johngalt.id/connect)');
    expect(note).not.toContain('fleet init');
  });

  it('names fleet init when the policy version went up', async () => {
    const note = await update({
      ...same,
      version: '0.14.0+99999999',
      tools: { version: '0.14.0', policyVersion: 2 },
    });
    expect(note).toContain('(version 2, against 1 now)');
    expect(note).toContain('`jeeves-tools fleet init`');
  });

  it.each([
    ['the same version', { ...same, tools: { version: '0.13.0' } }],
    ['no jeeves-admin', undefined],
    ['one it cannot read', { version: 1 }],
  ])('says nothing when the instance offers %s', async (_case, served) => {
    expect(await update(served)).toBeUndefined();
  });

  it("leaves the served version out when it can't read its own", async () => {
    await rm(join(admin.root, 'plugin', '.claude-plugin'), { recursive: true });
    const said = await start(
      serving({ ...same, version: '0.14.0+9', tools: { version: '0.14.0' } }),
    );
    expect(said).not.toContain('serves another version');
    // The check of jeeves-tools goes on without it.
    expect(said).toContain('npm install -g');
  });

  it('asks the instance for its status', async () => {
    const fetch = vi.fn(() => Promise.reject(new Error('offline')));
    await start({ fetch });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      'https://jeeves.johngalt.id/status',
      expect.anything(),
    );
  });
});
