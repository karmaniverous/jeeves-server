/**
 * What start reads for generation (Decisions 176, 177, 185): the service's own peer range, a package refused by range, a package whose files can't be read, and both inputs read with their digest from `claude.pluginDir` and `claude.jeevesDir`.
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { RuntimeConfig } from '../../config/types.js';
import { linkFolder } from '../../testing/folderLink.js';
import { packageVersion } from '../../util/packageVersion.js';
import { startDigest } from './buildInputs.js';
import { peerRangeOf, prepare, serviceRoot } from './prepare.js';

/** The workspace plugin package. */
const CLAUDE_ROOT = path.resolve(serviceRoot(), '..', 'claude');
/** Where the test folders go: ignored by git. */
const SCRATCH = path.resolve(serviceRoot(), '../../node_modules/.cache');

let dir: string;
let root: string;
/** A service root naming `range` as its peer range. */
const serviceWith = (range: string) => {
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({
      peerDependencies: { '@karmaniverous/jeeves-server-claude': range },
    }),
  );
};
/** A plugin folder of the workspace package's code and files (its build included), in range for this service. */
const pluginDir = (withFiles: boolean) => {
  const plugin = path.join(dir, 'plugin');
  fs.mkdirSync(plugin);
  fs.writeFileSync(
    path.join(plugin, 'package.json'),
    JSON.stringify({
      name: '@karmaniverous/jeeves-server-claude',
      version: '0.1.0',
      jeevesServer: packageVersion,
      main: path.relative(plugin, path.join(CLAUDE_ROOT, 'dist', 'index.js')),
    }),
  );
  if (withFiles)
    for (const folder of ['assets', 'dist', 'plugin', 'skills'])
      linkFolder(path.join(CLAUDE_ROOT, folder), path.join(plugin, folder));
  return plugin;
};
const jeevesDir = () => {
  const jeeves = path.join(dir, 'jeeves');
  fs.mkdirSync(path.join(jeeves, 'skills', 'general', 'jeeves-x'), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(jeeves, 'skills', 'general', 'jeeves-x', 'SKILL.md'),
    '---\nname: jeeves-x\ndescription: x\n---\n',
  );
  return jeeves;
};
const config = (claude: RuntimeConfig['claude']) =>
  ({ claude }) as RuntimeConfig;

beforeEach(() => {
  // On the checkout's drive: `main` below is a relative path to its build, and
  // Windows has none from one drive to another.
  fs.mkdirSync(SCRATCH, { recursive: true });
  dir = fs.mkdtempSync(path.join(SCRATCH, 'claude-prepare-'));
  root = path.join(dir, 'service');
  fs.mkdirSync(root);
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('prepare', () => {
  it("reads the service's own peer range", () => {
    expect(peerRangeOf(serviceRoot())).toBe('>=0.1.0-0');
    serviceWith('*');
    expect(peerRangeOf(root)).toBe('*');
    fs.writeFileSync(path.join(root, 'package.json'), '{}');
    expect(peerRangeOf(root)).toBe('');
  });

  it('refuses a package outside the range', async () => {
    serviceWith('>=9.0.0');
    const prepared = await prepare(
      config({ pluginDir: pluginDir(true) }),
      root,
    );
    expect(prepared).toMatchObject({ refusal: { reason: 'outOfRange' } });
  });

  it('reports inputs it cannot read, keeping the package', async () => {
    serviceWith('*');
    const prepared = await prepare(
      config({ pluginDir: pluginDir(false), jeevesDir: jeevesDir() }),
      root,
    );
    expect(prepared).toMatchObject({
      error: expect.stringMatching(/ENOENT/) as string,
    });
    expect('module' in prepared).toBe(true);
  });

  it('reports a missing general skills folder', async () => {
    serviceWith('*');
    const prepared = await prepare(
      config({ pluginDir: pluginDir(true), jeevesDir: path.join(dir, 'none') }),
      root,
    );
    expect(prepared).toMatchObject({
      error: expect.stringMatching(/claude\.jeevesDir has no/) as string,
    });
  });

  it("loads a checkout's own packages/claude without checking its ranges", async () => {
    const prepared = await prepare(
      config({ jeevesDir: jeevesDir() }),
      serviceRoot(),
    );
    expect(prepared).toMatchObject({ workspace: true });
    expect('start' in prepared && prepared.start.packageFiles).toHaveProperty([
      'package.json',
    ]);
  });

  it("checks the ranges of a package that is not the checkout's own", async () => {
    serviceWith('*');
    const prepared = await prepare(
      config({ pluginDir: pluginDir(true), jeevesDir: jeevesDir() }),
      root,
    );
    expect(prepared).toMatchObject({ workspace: false });
  });

  it('finds the general skills beside the service scope without claude.jeevesDir', async () => {
    serviceWith('*');
    // <dir>/lib/@karmaniverous/{jeeves-server,jeeves}: a global install.
    const scope = path.join(dir, 'lib', '@karmaniverous');
    const service = path.join(scope, 'jeeves-server');
    fs.mkdirSync(service, { recursive: true });
    fs.renameSync(
      path.join(root, 'package.json'),
      path.join(service, 'package.json'),
    );
    fs.renameSync(jeevesDir(), path.join(scope, 'jeeves'));
    const prepared = await prepare(
      config({ pluginDir: pluginDir(true) }),
      service,
    );
    expect(
      'start' in prepared && Object.keys(prepared.start.generalSkills),
    ).toEqual(['jeeves-x/SKILL.md']);
  });

  it('reads both inputs and their digest', async () => {
    serviceWith('*');
    const prepared = await prepare(
      config({ pluginDir: pluginDir(true), jeevesDir: jeevesDir() }),
      root,
    );
    if (!('start' in prepared)) throw new Error('not prepared');
    const { start } = prepared;
    expect(start.packageVersion).toBe('0.1.0');
    expect(Object.keys(start.generalSkills)).toEqual(['jeeves-x/SKILL.md']);
    expect(start.packageFiles).toHaveProperty(['package.json']);
    expect(start.digest).toBe(
      startDigest({
        packageVersion: start.packageVersion,
        packageFiles: start.packageFiles,
        generalSkills: start.generalSkills,
      }),
    );
  });
});
