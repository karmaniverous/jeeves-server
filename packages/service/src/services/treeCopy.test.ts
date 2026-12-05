// @vitest-environment node
/**
 * A copy owns its temporary folder while it runs (Decision 112's sweep must never take a long copy for a leftover, whatever the folder's modification time says) and gives it up when it ends, done or failed.
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isClaimedTemp, isTempSiblingName } from '../util/tempSibling.js';
import { scanTree } from './pathTree.js';
import { copyTree } from './treeCopy.js';

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tree-copy-'));
  fs.mkdirSync(path.join(dir, 'src', 'sub'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'sub', 'a.md'), 'a');
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

const noLinks = () => {
  throw new Error('no links in this tree');
};

/** Watch the copy's final rename: the temporary path and whether it was owned then. */
function watchRename(fail?: Error) {
  const seen: { temp: string; claimed: boolean }[] = [];
  const rename = fsp.rename.bind(fsp);
  vi.spyOn(fsp, 'rename').mockImplementation((from, to) => {
    seen.push({ temp: String(from), claimed: isClaimedTemp(String(from)) });
    return fail ? Promise.reject(fail) : rename(from, to);
  });
  return seen;
}

describe('copyTree', () => {
  it('owns its temporary folder until the copy is in place', async () => {
    const seen = watchRename();
    const target = path.join(dir, 'copy');
    await copyTree(await scanTree(path.join(dir, 'src')), target, noLinks);
    expect(fs.readFileSync(path.join(target, 'sub', 'a.md'), 'utf8')).toBe('a');
    expect(seen).toHaveLength(1);
    expect(isTempSiblingName(path.basename(seen[0].temp))).toBe(true);
    expect(seen[0].claimed).toBe(true);
    expect(isClaimedTemp(seen[0].temp)).toBe(false);
  });

  it('gives the temporary folder up, removed, when the copy fails', async () => {
    const seen = watchRename(new Error('rename failed'));
    await expect(
      copyTree(
        await scanTree(path.join(dir, 'src')),
        path.join(dir, 'copy'),
        noLinks,
      ),
    ).rejects.toThrow('rename failed');
    expect(seen[0].claimed).toBe(true);
    expect(isClaimedTemp(seen[0].temp)).toBe(false);
    expect(fs.readdirSync(dir)).toEqual(['src']);
  });
});
