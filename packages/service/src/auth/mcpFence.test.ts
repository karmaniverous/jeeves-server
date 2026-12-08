/**
 * The MCP fence (Decision 71): the built-in protected paths (the grant folder among them, Decision 145) as browse-path patterns (folders with everything below them, literal names escaped, paths under no root kept in their file system spelling, symbolic links resolved, roots behind links) and the fence of a config (the protected paths, then `mcp.scopes`), computed once per config load.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { makeRuntimeConfig, scopes } from '../testing/authFixture.js';
import { DEFAULT_RUNTIME_LIMITS } from '../testing/configDefaults.js';
import { getRoots, rootUrlOf } from '../util/platform.js';
import { mcpFence, protectedPatterns } from './mcpFence.js';
import { canAccessResolved } from './resolvedScope.js';
import { canAccessPath, canNavigatePath } from './scopeAccess.js';

const LINUX_ROOTS = getRoots({ srv: '/srv/data', etc: '/etc' }, 'linux');

describe('protectedPatterns', () => {
  it('fences a file as itself and a folder with everything below it', () => {
    expect(
      protectedPatterns(
        [
          { fsPath: '/etc/jeeves/config.json', kind: 'file' },
          { fsPath: '/srv/data/.export-cache/', kind: 'folder' },
        ],
        LINUX_ROOTS,
        'linux',
      ),
    ).toEqual(['/etc/jeeves/config.json', '/srv/.export-cache/**']);
  });

  it("fences a file's temporary files beside it, under the write path's name and 3.17's, and nothing else there", () => {
    const patterns = protectedPatterns(
      [{ fsPath: '/etc/jeeves/config.json', kind: 'temps' }],
      LINUX_ROOTS,
      'linux',
    );
    expect(patterns).toEqual([
      '/etc/jeeves/.config.json.jeeves-tmp-*',
      '/etc/jeeves/.config.json.*.tmp',
    ]);
    const fence = [scopes(['/**'], patterns)];
    for (const temp of ['jeeves-tmp-0a1b2c3d4e5f', '0a1b2c3d4e5f.tmp'])
      expect(canAccessPath(`/etc/jeeves/.config.json.${temp}`, fence)).toBe(
        false,
      );
    expect(canAccessPath('/etc/jeeves/config.json', fence)).toBe(true);
    for (const other of [
      '/etc/jeeves/.other.json.0a1b.tmp',
      '/etc/jeeves/.other.json.jeeves-tmp-0a1b',
      '/etc/.config.json.0a1b.tmp',
      '/etc/.config.json.jeeves-tmp-0a1b',
    ])
      expect(canAccessPath(other, fence)).toBe(true);
  });

  it('keeps a path under no root in its file system spelling, as canonical request paths spell it', () => {
    expect(
      protectedPatterns(
        [{ fsPath: '/opt/jeeves/config.json', kind: 'file' }],
        LINUX_ROOTS,
        'linux',
      ),
    ).toEqual(['/opt/jeeves/config.json']);
  });

  it('maps Windows paths to their drive', () => {
    expect(
      protectedPatterns(
        [{ fsPath: 'D:\\Jeeves\\config.json', kind: 'file' }],
        [],
        'win32',
      ),
    ).toEqual(['/d/Jeeves/config.json']);
  });

  it('escapes glob syntax, so the pattern matches only the literal path', () => {
    const [pattern] = protectedPatterns(
      [{ fsPath: '/srv/data/a (b)/[c]*/{d,e}!', kind: 'folder' }],
      LINUX_ROOTS,
      'linux',
    );
    const fence = [scopes(['/**'], [pattern])];
    expect(canAccessPath('/srv/a (b)/[c]*/{d,e}!/x.md', fence)).toBe(false);
    expect(canAccessPath('/srv/a (b)/[c]*/{d,e}!', fence)).toBe(false);
    expect(canAccessPath('/srv/a b/c/d/x.md', fence)).toBe(true);
    expect(canAccessPath('/srv/a (b)/[c]x/{d,e}!/x.md', fence)).toBe(true);
  });
});

describe('mcpFence', () => {
  const dir = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-fence-')),
  );
  const configPath = path.join(dir, 'real', 'config.json');
  fs.mkdirSync(path.dirname(configPath));
  fs.writeFileSync(configPath, '{}');
  const roots = { base: dir };
  const urlOf = (p: string) => rootUrlOf(p, getRoots(roots)) as string;

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const configFor = (overrides: object) =>
    makeRuntimeConfig({
      overrides: {
        configPath,
        roots,
        exportCachePath: path.join(dir, 'exports'),
        diagramCachePath: path.join(dir, 'diagrams'),
        ...overrides,
      },
    });

  it('fences the config file and both caches, read and navigate alike', () => {
    const fence = mcpFence(configFor({}));
    expect(fence).toHaveLength(1);
    expect(canAccessPath(urlOf(configPath), fence)).toBe(false);
    for (const companion of ['.lock', '.lock/x', '.lock.takeover'])
      expect(canAccessPath(urlOf(configPath) + companion, fence)).toBe(false);
    for (const temp of ['ab12.tmp', 'jeeves-tmp-ab12'])
      expect(
        canAccessPath(
          `${urlOf(path.join(dir, 'real'))}/.config.json.${temp}`,
          fence,
        ),
      ).toBe(false);
    expect(
      canAccessPath(`${urlOf(path.join(dir, 'exports'))}/a.pdf`, fence),
    ).toBe(false);
    expect(canNavigatePath(urlOf(path.join(dir, 'diagrams')), fence)).toBe(
      false,
    );
    expect(
      canAccessPath(`${urlOf(path.join(dir, 'real'))}/other.json`, fence),
    ).toBe(true);
    expect(canNavigatePath(urlOf(path.join(dir, 'real')), fence)).toBe(true);
  });

  it.each([
    ['enabled', true],
    ['configured but disabled', false],
  ])(
    'fences grantDir and everything in it while %s (Decisions 131, 145)',
    (_name, enabled) => {
      const grantDir = path.join(dir, 'grants');
      const fence = mcpFence(
        configFor({
          authorizationServer: {
            enabled,
            grantDir,
            accessTokenTtlSeconds: 3600,
            grantIdleDays: 30,
            clients: { allow: [], static: [] },
          },
        }),
      );
      expect(canNavigatePath(urlOf(grantDir), fence)).toBe(false);
      expect(
        canAccessPath(`${urlOf(grantDir)}/${'A'.repeat(22)}.json`, fence),
      ).toBe(false);
      expect(canAccessPath(`${urlOf(dir)}/grants-not.json`, fence)).toBe(true);
      // Without one, nothing more is fenced.
      expect(
        canAccessPath(`${urlOf(grantDir)}/x.json`, mcpFence(configFor({}))),
      ).toBe(true);
    },
  );

  it('fences the real path of a config loaded through a linked folder', () => {
    // A junction on Windows (no elevation needed), a symbolic link elsewhere.
    const link = path.join(dir, 'linked');
    fs.symlinkSync(path.dirname(configPath), link, 'junction');
    const fence = mcpFence(
      configFor({ configPath: path.join(link, 'config.json') }),
    );
    expect(canAccessPath(urlOf(configPath), fence)).toBe(false);
  });

  it('adds mcp.scopes as its own object, after the protected paths', () => {
    const fenceScopes = scopes(['/**'], ['/base/private/**']);
    const fence = mcpFence(
      configFor({
        mcp: { ...DEFAULT_RUNTIME_LIMITS.mcp, scopes: fenceScopes },
      }),
    );
    expect(fence).toHaveLength(2);
    expect(fence[1]).toBe(fenceScopes);
  });

  it.skipIf(process.platform === 'win32')(
    // Configured roots exist only off Windows.
    'fences the config under a root configured through a link, loaded in its real spelling',
    () => {
      const rootLink = path.join(dir, 'root-link');
      fs.symlinkSync(dir, rootLink, 'dir');
      try {
        const linkedRoots = { docs: rootLink };
        const fence = mcpFence(configFor({ roots: linkedRoots }));
        const rootsOf = () => getRoots(linkedRoots);
        expect(
          canAccessResolved('/docs/real/config.json', fence, rootsOf),
        ).toBe(false);
        expect(
          canAccessResolved('/docs//real/config.json', fence, rootsOf),
        ).toBe(false);
        expect(canAccessResolved('/docs/real/other.json', fence, rootsOf)).toBe(
          true,
        );
      } finally {
        fs.rmSync(rootLink, { force: true });
      }
    },
  );

  it('is computed once per config load', () => {
    const config = configFor({});
    expect(mcpFence(config)).toBe(mcpFence(config));
    expect(mcpFence(configFor({}))).not.toBe(mcpFence(config));
  });
});
