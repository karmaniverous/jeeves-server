import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import {
  ADMIN_HOOK_SCRIPTS_DIR,
  findPackageRoot,
  HOOK_SCRIPTS_DIR,
  packageRoot,
  readPackageFiles,
  readSourceFiles,
  readToolsFiles,
  readTree,
  SKILLS_HOOK_SCRIPTS_DIR,
} from './files.js';
import { text } from './generate/tree.js';

describe('readTree', () => {
  const dirs: string[] = [];
  afterAll(async () => {
    await Promise.all(dirs.map((dir) => rm(dir, { recursive: true })));
  });

  it('reads every file by POSIX path, folders left out', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jeeves-claude-'));
    dirs.push(dir);
    await mkdir(join(dir, 'a', 'b'), { recursive: true });
    await mkdir(join(dir, 'empty'));
    await writeFile(join(dir, 'top.md'), 'top');
    await writeFile(join(dir, 'a', 'b', 'deep.md'), 'deep');
    const tree = await readTree(dir);
    expect(Object.keys(tree).sort()).toEqual(['a/b/deep.md', 'top.md']);
    expect(text(tree['a/b/deep.md'])).toBe('deep');
  });
});

describe('readSourceFiles', () => {
  it('reads package.json and the plugin folders of this package', async () => {
    const files = await readSourceFiles();
    const paths = Object.keys(files);
    expect(paths).toContain('package.json');
    expect(paths).toContain('assets/icon.svg');
    expect(paths).toContain('plugin/instance/agents/researcher.md');
    expect(paths).toContain('plugin/instance/hooks/hooks.json');
    expect(paths).toContain('skills/jeeves-status/SKILL.md');
    expect(paths.filter((path) => path.startsWith('src/'))).toEqual([]);
  });
});

describe('readPackageFiles', () => {
  const dirs: string[] = [];
  afterAll(async () => {
    await Promise.all(dirs.map((dir) => rm(dir, { recursive: true })));
  });

  /** A package root with one file in each folder, built or not. */
  const fakePackage = async (built: boolean): Promise<string> => {
    const root = await mkdtemp(join(tmpdir(), 'jeeves-claude-pkg-'));
    dirs.push(root);
    await writeFile(join(root, 'package.json'), '{}');
    for (const folder of ['assets', 'plugin/instance/hooks', 'skills']) {
      await mkdir(join(root, folder), { recursive: true });
      await writeFile(join(root, folder, 'a.txt'), folder);
    }
    if (built) {
      await mkdir(join(root, HOOK_SCRIPTS_DIR), { recursive: true });
      await writeFile(join(root, HOOK_SCRIPTS_DIR, 'jeeves.mjs'), 'hooks');
      await mkdir(join(root, SKILLS_HOOK_SCRIPTS_DIR), { recursive: true });
      await writeFile(
        join(root, SKILLS_HOOK_SCRIPTS_DIR, 'review.mjs'),
        'review',
      );
      await mkdir(join(root, ADMIN_HOOK_SCRIPTS_DIR), { recursive: true });
      await writeFile(join(root, ADMIN_HOOK_SCRIPTS_DIR, 'admin.mjs'), 'admin');
    }
    return root;
  };

  it("places each plugin's built hook scripts in its hooks/", async () => {
    const files = await readPackageFiles(await fakePackage(true));
    expect(Object.keys(files).sort()).toEqual([
      'assets/a.txt',
      'package.json',
      'plugin/instance/hooks/a.txt',
      'plugin/instance/hooks/jeeves.mjs',
      'plugin/jeeves-admin/hooks/admin.mjs',
      'plugin/jeeves-skills/hooks/review.mjs',
      'skills/a.txt',
    ]);
    expect(text(files['plugin/instance/hooks/jeeves.mjs'])).toBe('hooks');
    expect(text(files['plugin/jeeves-skills/hooks/review.mjs'])).toBe('review');
  });

  it("refuses a package whose jeeves-skills scripts weren't built", async () => {
    const root = await fakePackage(true);
    await rm(join(root, SKILLS_HOOK_SCRIPTS_DIR), { recursive: true });
    await expect(readPackageFiles(root)).rejects.toThrow(
      /No hook scripts in .*skills-hooks: build the package first/,
    );
  });

  it('refuses a package that was not built', async () => {
    await expect(readPackageFiles(await fakePackage(false))).rejects.toThrow(
      /No hook scripts in .*plugin-hooks: build the package first/,
    );
  });
});

describe('readToolsFiles', () => {
  it("reads what npm publishes, not a checkout's private files", async () => {
    const root = await mkdtemp(join(tmpdir(), 'jeeves-tools-'));
    try {
      const write = async (path: string): Promise<void> => {
        await mkdir(join(root, path, '..'), { recursive: true });
        await writeFile(join(root, path), path);
      };
      const own = [
        'LICENSE',
        'README.md',
        'dist/cli/index.js',
        'dist/skills/a/.hidden',
        'package.json',
      ];
      await Promise.all(
        [
          ...own,
          'node_modules/zod/package.json',
          '.env.local',
          '.git/config',
          'e2e-config.local.json',
          'package.json.bak',
          'src/index.ts',
        ].map(write),
      );
      const files = await readToolsFiles(root);
      expect(Object.keys(files).sort()).toEqual(own);
      expect(text(files['dist/cli/index.js'])).toBe('dist/cli/index.js');
    } finally {
      await rm(root, { recursive: true });
    }
  });
});

describe('findPackageRoot', () => {
  it('finds this package from any folder inside it', () => {
    const root = packageRoot();
    expect(findPackageRoot(join(root, 'dist', 'chunks'))).toBe(root);
    expect(findPackageRoot(join(root, 'src', 'generate'))).toBe(root);
  });

  it("passes over another package's package.json, and fails above every one", () => {
    expect(() => findPackageRoot(join(packageRoot(), '..'))).toThrow(
      /No @karmaniverous\/jeeves-server-claude package.json/,
    );
  });
});
