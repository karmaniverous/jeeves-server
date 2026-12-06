/**
 * `scanTree` reads a tree without following links; `withoutTempSiblings` is the tree a copy carries: no temporary sibling, nothing a temporary folder holds, and the size of what is left (Decision 118).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { scanTree, withoutTempSiblings } from './pathTree.js';

let top: string;

beforeEach(() => {
  top = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-tree-'));
  fs.mkdirSync(path.join(top, 'sub', '.c.jeeves-tmp-ff00'), {
    recursive: true,
  });
  fs.writeFileSync(path.join(top, 'a.md'), 'aaa');
  fs.writeFileSync(path.join(top, '.a.md.jeeves-tmp-0a1b'), 'draft');
  fs.writeFileSync(path.join(top, '.a.md.jeeves-tmp-keep-0a1b'), 'pk');
  fs.writeFileSync(path.join(top, 'sub', 'b.md'), 'bb');
  fs.writeFileSync(path.join(top, 'sub', '.c.jeeves-tmp-ff00', 'in.md'), 'i');
});

afterEach(() => {
  fs.rmSync(top, { recursive: true, force: true });
});

const relatives = (entries: { relative: string }[]) =>
  entries.map((e) => e.relative.split(path.sep).join('/'));

describe('scanTree', () => {
  it('lists every entry, parents first, with the size of the files', async () => {
    const tree = await scanTree(top);
    expect(relatives(tree.entries)).toEqual([
      '',
      '.a.md.jeeves-tmp-0a1b',
      '.a.md.jeeves-tmp-keep-0a1b',
      'a.md',
      'sub',
      'sub/.c.jeeves-tmp-ff00',
      'sub/.c.jeeves-tmp-ff00/in.md',
      'sub/b.md',
    ]);
    expect(tree.bytes).toBe(13);
  });
});

describe('withoutTempSiblings', () => {
  it('drops temporary siblings and what they hold, and recounts the bytes', async () => {
    const tree = withoutTempSiblings(await scanTree(top));
    expect(relatives(tree.entries)).toEqual([
      '',
      '.a.md.jeeves-tmp-keep-0a1b',
      'a.md',
      'sub',
      'sub/b.md',
    ]);
    expect(tree.bytes).toBe(7);
  });

  it('keeps the top, whatever its name', async () => {
    const tree = withoutTempSiblings(
      await scanTree(path.join(top, 'sub', '.c.jeeves-tmp-ff00')),
    );
    expect(relatives(tree.entries)).toEqual(['', 'in.md']);
  });
});
