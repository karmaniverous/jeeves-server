/**
 * Loading the plugin package (Decisions 177, 185): the ESM entry a folder exports, both range checks (pre-releases admitted), a missing package, `claude.pluginDir` imported by file URL, and the package resolved by name with its root from `packageRoot()`.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { linkFolder } from '../../testing/folderLink.js';
import {
  entryOf,
  loadPlugin,
  PLUGIN_PACKAGE,
  type PluginModule,
  rangeRefusal,
} from './pluginPackage.js';
import { peerRangeOf, serviceRoot } from './prepare.js';

const PEER = '>=0.1.0-0 <0.2.0';

describe('entryOf', () => {
  it.each([
    [
      'a conditional import',
      { exports: { '.': { import: { default: './d/i.js' } } } },
      'd/i.js',
    ],
    ['a plain import', { exports: { '.': { import: './d/p.js' } } }, 'd/p.js'],
    ['main', { main: './m.js' }, 'm.js'],
  ])('reads %s', (_name, manifest, entry) => {
    expect(entryOf('/pkg', manifest)).toBe(path.join('/pkg', entry));
  });

  it('refuses a package naming none', () => {
    expect(() => entryOf('/pkg', { exports: { '.': {} } })).toThrow(
      /names no ESM entry/,
    );
  });
});

describe('rangeRefusal', () => {
  const ok = { jeevesServer: '>=3.20.0-0 <4.0.0', peerRange: PEER };
  it.each([
    ['0.1.0', '3.20.0', undefined],
    ['0.1.0-rc.1', '3.20.0-rc.2', undefined],
    // A later patch's pre-release: semver admits it only with includePrerelease.
    ['0.1.1-rc.1', '3.20.1-rc.1', undefined],
    ['0.0.0', '3.20.0', 'outOfRange'],
    ['0.2.0-rc.1', '3.20.0', 'outOfRange'],
    ['not-a-version', '3.20.0', 'outOfRange'],
    ['0.1.0', '4.0.0-rc.0', 'serverOutOfRange'],
    ['0.1.0', '3.21.0-rc.0', undefined],
    ['0.2.0', '3.20.0', 'outOfRange'],
    ['0.1.0', '3.19.0', 'serverOutOfRange'],
    ['0.1.0', '4.0.0', 'serverOutOfRange'],
  ])('package %s on service %s: %s', (version, serviceVersion, reason) => {
    expect(rangeRefusal({ ...ok, version, serviceVersion })?.reason).toBe(
      reason,
    );
  });

  it.each([
    // A plain lower bound refuses its own pre-releases.
    ['>=3.20.0 <4.0.0', '3.20.0-rc.1', 'serverOutOfRange'],
    // A range with pre-release bounds admits the pre-releases it names.
    ['3.20.0-rc.1', '3.20.0-rc.1', undefined],
    ['>=3.20.0-rc.1 <=3.20.0-rc.9', '3.20.0-rc.5', undefined],
    ['>=3.20.0-rc.1 <=3.20.0-rc.9', '3.20.0-rc.10', 'serverOutOfRange'],
  ])(
    'jeevesServer %s on service %s: %s',
    (jeevesServer, serviceVersion, reason) => {
      expect(
        rangeRefusal({ ...ok, jeevesServer, version: '0.1.0', serviceVersion })
          ?.reason,
      ).toBe(reason);
    },
  );

  describe("the service's own peer range", () => {
    // No upper bound (owner, 2026-12-15): the package's jeevesServer range
    // says which services it supports, so a later plugin line is admitted.
    const peerRange = peerRangeOf(serviceRoot());
    const jeevesServer = '>=3.20.0-0 <4.0.0';
    it.each([
      ['0.1.0', '3.20.0', undefined],
      ['0.3.0', '3.20.0', undefined],
      ['1.0.0', '3.21.0', undefined],
      ['2.0.0-rc.1', '3.20.0', undefined],
      ['0.1.0-rc.1', '3.20.0', undefined],
      ['0.0.0', '3.20.0', 'outOfRange'],
      ['0.0.9-rc.1', '3.20.0', 'outOfRange'],
    ])('package %s on service %s: %s', (version, serviceVersion, reason) => {
      expect(
        rangeRefusal({ version, jeevesServer, peerRange, serviceVersion })
          ?.reason,
      ).toBe(reason);
    });
  });

  it('refuses a package without a jeevesServer range, naming both', () => {
    expect(
      rangeRefusal({
        version: '0.1.0',
        jeevesServer: undefined,
        peerRange: PEER,
        serviceVersion: '3.20.0',
      }),
    ).toEqual({
      reason: 'serverOutOfRange',
      message: expect.stringContaining(
        'supports jeeves-server undefined, not 3.20.0',
      ) as string,
    });
  });
});

describe('loadPlugin', () => {
  let dir: string;
  const module = { packageRoot: () => dir } as unknown as PluginModule;
  const writePackage = (version: string) => {
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: PLUGIN_PACKAGE,
        version,
        jeevesServer: '>=3.20.0-0 <4.0.0',
        exports: { '.': { import: { default: './dist/index.js' } } },
      }),
    );
  };
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-package-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('imports claude.pluginDir by its entry file URL', async () => {
    writePackage('0.1.0');
    const imported: string[] = [];
    const load = await loadPlugin({
      pluginDir: dir,
      peerRange: PEER,
      serviceVersion: '3.20.0',
      importer: (specifier) => {
        imported.push(specifier);
        return Promise.resolve(module);
      },
    });
    expect(imported).toEqual([
      pathToFileURL(path.join(dir, 'dist/index.js')).href,
    ]);
    expect(load).toEqual({
      ok: true,
      plugin: { module, root: dir, version: '0.1.0', workspace: false },
    });
  });

  it("skips both ranges for the checkout's own package, by its real path", async () => {
    writePackage('0.0.0');
    const link = `${dir}-link`;
    linkFolder(dir, link);
    try {
      const load = await loadPlugin({
        pluginDir: dir,
        peerRange: PEER,
        serviceVersion: '3.19.0',
        workspaceDir: link,
        importer: () => Promise.resolve(module),
      });
      expect(load).toEqual({
        ok: true,
        plugin: { module, root: dir, version: '0.0.0', workspace: true },
      });
    } finally {
      fs.rmSync(link);
    }
  });

  it('checks the ranges when the workspace folder is elsewhere or absent', async () => {
    writePackage('0.0.0');
    const load = await loadPlugin({
      pluginDir: dir,
      peerRange: PEER,
      serviceVersion: '3.20.0',
      workspaceDir: path.join(dir, 'none'),
      importer: () => Promise.resolve(module),
    });
    expect(!load.ok && load.refusal.reason).toBe('outOfRange');
  });

  it('resolves the package by name and takes its root from packageRoot()', async () => {
    writePackage('0.1.5');
    const imported: string[] = [];
    const load = await loadPlugin({
      peerRange: PEER,
      serviceVersion: '3.20.0',
      importer: (specifier) => {
        imported.push(specifier);
        return Promise.resolve(module);
      },
    });
    expect(imported).toEqual([PLUGIN_PACKAGE]);
    expect(load.ok && load.plugin.version).toBe('0.1.5');
  });

  it('refuses a package without a version', async () => {
    writePackage('0.1.0');
    const manifest = JSON.parse(
      fs.readFileSync(path.join(dir, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    delete manifest['version'];
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(manifest));
    const load = await loadPlugin({
      pluginDir: dir,
      peerRange: PEER,
      serviceVersion: '3.20.0',
      importer: () => Promise.resolve(module),
    });
    expect(!load.ok && load.refusal.reason).toBe('outOfRange');
  });

  it('refuses a package out of range', async () => {
    writePackage('0.0.0');
    const load = await loadPlugin({
      pluginDir: dir,
      peerRange: PEER,
      serviceVersion: '3.20.0',
      importer: () => Promise.resolve(module),
    });
    expect(!load.ok && load.refusal.reason).toBe('outOfRange');
  });

  it.each([
    ['beside the service', undefined],
    ['from claude.pluginDir', 'missing'],
  ])('says how to install a package missing %s', async (_where, sub) => {
    const load = await loadPlugin({
      ...(sub ? { pluginDir: path.join(dir, sub) } : {}),
      peerRange: PEER,
      serviceVersion: '3.20.0',
      importer: () => Promise.reject(new Error('Cannot find package')),
    });
    expect(load.ok).toBe(false);
    expect(!load.ok && load.refusal).toMatchObject({
      reason: 'missing',
      message: expect.stringMatching(
        sub
          ? /from .*missing \(/
          : /from beside the service \(Cannot find package\)/,
      ) as string,
    });
  });

  it('loads the workspace package by default', async () => {
    const load = await loadPlugin({ peerRange: '*', serviceVersion: '3.20.0' });
    expect(load.ok && typeof load.plugin.module.generate).toBe('function');
  });
});
