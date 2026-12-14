import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { readPackageFiles, readTree } from './files.js';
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

describe('readPackageFiles', () => {
  it('reads package.json and the plugin folders of this package', async () => {
    const files = await readPackageFiles();
    const paths = Object.keys(files);
    expect(paths).toContain('package.json');
    expect(paths).toContain('assets/icon.svg');
    expect(paths).toContain('plugin/instance/agents/researcher.md');
    expect(paths).toContain('skills/jeeves-status/SKILL.md');
    expect(paths.filter((path) => path.startsWith('src/'))).toEqual([]);
  });
});
