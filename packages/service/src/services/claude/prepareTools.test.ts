/**
 * Finding jeeves-tools (spec 3.22 Design 2): beside the service or in `claude.toolsDir`, nowhere else; nothing when it isn't installed, or when the instance's own plugins couldn't be prepared; a problem for a folder that can't be read and for a plugin package without `generateAdmin()`.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { RuntimeConfig } from '../../config/types.js';
import {
  preparedPackage,
  writeToolsPackage,
} from '../../testing/toolsPackage.js';
import type { Prepared } from './prepare.js';
import { prepareTools } from './prepareTools.js';

let dir: string;
let scope: string;
let service: string;
let ready: Extract<Prepared, { start: unknown }>;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prepare-tools-'));
  // <dir>/lib/@karmaniverous/jeeves-server: a global install.
  scope = path.join(dir, 'lib', '@karmaniverous');
  service = path.join(scope, 'jeeves-server');
  fs.mkdirSync(service, { recursive: true });
  ready = await preparedPackage();
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const configOf = (toolsDir?: string) =>
  ({ claude: { ...(toolsDir ? { toolsDir } : {}) } }) as RuntimeConfig;

const prepare = (toolsDir?: string, prepared: Prepared = ready) =>
  prepareTools(configOf(toolsDir), prepared, service);

describe('prepareTools', () => {
  it('finds the package beside the service, and digests its files', async () => {
    const beside = path.join(scope, 'jeeves-tools');
    writeToolsPackage(beside);
    const found = await prepare();
    expect(found).toMatchObject({ root: beside });
    if (!('module' in found)) throw new Error('not found');
    expect(found.toolsFiles).toHaveProperty(['package.json']);
    expect(await prepare()).toMatchObject({ digest: found.digest });
    writeToolsPackage(beside, '0.13.1');
    expect(await prepare()).not.toMatchObject({ digest: found.digest });
  });

  it('takes claude.toolsDir over the one beside the service', async () => {
    writeToolsPackage(path.join(scope, 'jeeves-tools'));
    const other = writeToolsPackage(path.join(dir, 'other'));
    expect(await prepare(other)).toMatchObject({ root: other });
  });

  it('finds nothing when it is not installed there', async () => {
    writeToolsPackage(path.join(dir, 'jeeves-tools'));
    expect(await prepare()).toEqual({ absent: true });
  });

  it("offers nothing, silently, when the instance's own plugins were not prepared", async () => {
    const tools = writeToolsPackage(path.join(dir, 'tools'));
    expect(
      await prepare(tools, { refusal: { reason: 'missing', message: 'x' } }),
    ).toEqual({ absent: true });
  });

  it('reports a claude.toolsDir that holds no package', async () => {
    const none = path.join(dir, 'none');
    expect(await prepare(none)).toEqual({
      problem: {
        code: 'NO_INPUTS',
        message: expect.stringContaining(none) as string,
      },
    });
  });

  it('reports a plugin package that has no generateAdmin()', async () => {
    const { module } = ready;
    const old = {
      ...ready,
      start: { ...ready.start, packageVersion: '0.4.0' },
      module: { ...module, generateAdmin: undefined },
    };
    const tools = writeToolsPackage(path.join(dir, 'tools'));
    expect(await prepare(tools, old)).toMatchObject({
      problem: {
        code: 'PACKAGE_TOO_OLD',
        message: expect.stringContaining('0.4.0') as string,
      },
    });
  });
});
