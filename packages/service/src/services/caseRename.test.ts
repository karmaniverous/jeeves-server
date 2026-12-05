/**
 * Case-only renames: told apart from a conflict on any filesystem (not by the host's platform), never for a hard link or a case-sensitive sibling, and renamed back when the second step fails.
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { isTempSiblingName } from '../util/tempSibling.js';
import { SWEEP_AGE_MS, sweepFolder } from '../util/tempSweep.js';
import { isCaseOnlyRename, renameViaTemp } from './caseRename.js';

const same = { dev: 1, ino: 7 };

describe('isCaseOnlyRename', () => {
  const dir = path.join(path.sep, 'j', 'r');
  const a = path.join(dir, 'a.md');

  it('holds for another case of one entry in its folder', () => {
    expect(
      isCaseOnlyRename(a, path.join(dir, 'A.md'), same, same, ['a.md']),
    ).toBe(true);
  });

  it.each([
    ['the same spelling', a, same, ['a.md']],
    [
      'another name (a hard link)',
      path.join(dir, 'b.md'),
      same,
      ['a.md', 'b.md'],
    ],
    ['another folder', path.join(path.sep, 'j', 's', 'A.md'), same, ['a.md']],
    ['another file', path.join(dir, 'A.md'), { dev: 1, ino: 8 }, ['a.md']],
    ['nothing there', path.join(dir, 'A.md'), null, ['a.md']],
    [
      'a sibling the folder lists (case-sensitive)',
      path.join(dir, 'A.md'),
      same,
      ['A.md', 'a.md'],
    ],
  ] as const)('does not hold for %s', (_label, target, id, names) => {
    expect(isCaseOnlyRename(a, target, same, id, names)).toBe(false);
  });
});

describe('renameViaTemp', () => {
  let dir = '';

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('parks the entry under a name the orphan sweep never takes, even when it is left there', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-case-'));
    const from = path.join(dir, 'a.md');
    fs.writeFileSync(from, 'a');
    const old = (Date.now() - 2 * SWEEP_AGE_MS) / 1000;
    fs.utimesSync(from, old, old);
    // The second step fails, and so does the rename back: the entry stays parked.
    const rename = fsp.rename.bind(fsp);
    vi.spyOn(fsp, 'rename')
      .mockImplementationOnce((a, b) => rename(a, b))
      .mockRejectedValue(new Error('EBUSY'));
    await expect(renameViaTemp(from, path.join(dir, 'A.md'))).rejects.toThrow(
      'EBUSY',
    );
    const [parked] = fs.readdirSync(dir);
    expect(parked).toMatch(/^\.A\.md\.jeeves-tmp-keep-[0-9a-f]{12}$/);
    expect(isTempSiblingName(parked)).toBe(false);
    expect(await sweepFolder(dir)).toEqual([]);
    expect(fs.readFileSync(path.join(dir, parked), 'utf8')).toBe('a');
  });

  it('renames through a temporary name', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-case-'));
    fs.writeFileSync(path.join(dir, 'a.md'), 'a');
    await renameViaTemp(path.join(dir, 'a.md'), path.join(dir, 'b.md'));
    expect(fs.readdirSync(dir)).toEqual(['b.md']);
  });

  it('renames back when the second step fails', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-case-'));
    fs.writeFileSync(path.join(dir, 'a.md'), 'a');
    const rename = fsp.rename.bind(fsp);
    vi.spyOn(fsp, 'rename').mockImplementation(async (from, to) => {
      if (path.basename(String(to)) === 'b.md') throw new Error('busy');
      return rename(from, to);
    });
    await expect(
      renameViaTemp(path.join(dir, 'a.md'), path.join(dir, 'b.md')),
    ).rejects.toThrow('busy');
    expect(fs.readdirSync(dir)).toEqual(['a.md']);
  });
});
