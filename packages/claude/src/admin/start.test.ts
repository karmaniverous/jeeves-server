import { readFile, rm, writeFile } from 'node:fs/promises';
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
import { runOn, runOnCommand } from './runsOn.js';
import { ADMIN_TEMPLATES as T } from './text.js';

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

/** The prefix a test installs copies under. */
const prefix = (name: string): string => join(admin.root, name);

// The copies are links, which Windows runners can't make; the Windows layout
// has its own tests in copies.test.ts.
describe.skipIf(process.platform === 'win32')('in a cloud session', () => {
  const cloud = (path: string): Partial<AdminRun> => ({
    env: { CLAUDE_CODE_REMOTE: 'true', PATH: path },
  });
  /** Ready, with how to sign in from here. */
  const ready = said(READY, filled(T.signInCloud));
  const installFailed = (reason: string, then = ''): string =>
    filled(T.installFailed, {
      version: VERSION,
      reason,
      command: `npm install -g "${admin.tgz}"${then}`,
    });
  const tooOld = (node: string): string =>
    filled(T.nodeCloud, {
      version: VERSION,
      min: '24.22.2',
      node,
      reason: 'no reason was given',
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
      expect(await start({ ...cloud(path), install }, input)).toBe(ready);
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
    expect(await start({ ...run, install })).toBe(ready);
    expect(install).toHaveBeenCalledExactlyOnceWith(admin.tgz, run.env);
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
    const install = () => Promise.resolve('npm error code E403');
    expect(await start({ ...cloud('/none'), install })).toBe(
      said(installFailed('npm error code E403')),
    );
  });

  it('says when the installed version is not the one that runs', async () => {
    const old = await installCopy(prefix('old'), '0.12.0');
    const install = () => Promise.resolve(null);
    const shadowed = (found: string): string =>
      said(filled(T.installShadowed, { version: VERSION, found }));
    expect(await start({ ...cloud(old), install })).toBe(
      shadowed(`another copy, \`${old}/jeeves-tools\` (version 0.12.0)`),
    );
    expect(await start({ ...cloud('/none'), install })).toBe(
      shadowed('not on `PATH`'),
    );
  });

  it('names the copy that is there when it could not install its own', async () => {
    const old = await installCopy(prefix('old'), '0.12.0');
    const there = copyThere(old, '0.12.0');
    const install = () => Promise.resolve('npm error code E403');
    expect(await start({ ...cloud(old), install })).toBe(
      said(installFailed('npm error code E403'), there),
    );
    expect(
      await start({ ...cloud(old), install, nodeVersion: 'v22.24.0' }),
    ).toBe(said(tooOld('v22.24.0'), there));
  });

  it('names no copy that a failed install took away', async () => {
    const old = await installCopy(prefix('old'), '0.12.0');
    const install = async () => {
      await rm(prefix('old'), { recursive: true });
      return 'npm was stopped';
    };
    expect(await start({ ...cloud(old), install })).toBe(
      said(installFailed('npm was stopped')),
    );
  });

  it("doesn't call its version ready on too old a Node", async () => {
    const bin = await installCopy(prefix('a'), VERSION);
    const run = { ...cloud(bin), nodeVersion: 'v22.24.0' };
    expect(await start(run)).toBe(
      said(tooOld('v22.24.0'), copyThere(bin, VERSION)),
    );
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
    expect(await start(own(there))).toBe(ready);
    expect(await first(there)).toBe(`#!/usr/bin/env -S ${node}`);

    const bin = join(prefix('new'), 'bin');
    const install = async () => {
      await installCopy(prefix('new'), VERSION);
      return null;
    };
    expect(await start({ ...own(bin), install })).toBe(ready);
    expect(await first(bin)).toBe(`#!/usr/bin/env -S ${node}`);
  });

  it("says so when the command can't be made to run on it", async () => {
    const bin = await installCopy(prefix('a'), VERSION);
    await writeFile(join(bin, 'jeeves-tools'), '#!/bin/sh\n');
    const env = { ...cloud(bin).env, JEEVES_HOOKS_NODE: '/own/node' };
    const why = await runOn(join(bin, 'jeeves-tools'), '/own/node');
    expect(await start({ env })).toBe(
      said(
        installFailed(why ?? '', ` && ${runOnCommand('/own/node')}`),
        copyThere(bin, VERSION),
      ),
    );
  });

  it('installs nothing on too old a Node, and says which one it needs', async () => {
    const install = vi.fn(() => Promise.resolve(null));
    const nodeVersion = 'v24.22.1';
    expect(await start({ ...cloud('/none'), install, nodeVersion })).toBe(
      said(tooOld(nodeVersion)),
    );
    expect(install).not.toHaveBeenCalled();
  });
});
