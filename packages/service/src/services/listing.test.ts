/**
 * The listing order, cursor and detail cache (Decision 40) on their own: null sort keys, names equal under locale order, a cursor past the end, the type-filter spellings, cache expiry and the folder limit, and unreadable entries.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { listingView } from './listingBatch.js';
import { decodeCursor, encodeCursor } from './listingCursor.js';
import { folderDetails, invalidateListing } from './listingDetails.js';
import { compareRows, type ListingRow, startAfter } from './listingOrder.js';

const row = (name: string, key: ListingRow['key'], isDir = false) => ({
  name,
  key,
  isDir,
});

describe('compareRows', () => {
  it('puts a null key first ascending and last descending, folders first', () => {
    const rows = [row('b', 5), row('z', null), row('dir', 1, true)];
    expect(
      [...rows].sort((x, y) => compareRows(x, y, 'asc')).map((r) => r.name),
    ).toEqual(['dir', 'z', 'b']);
    expect(
      [...rows].sort((x, y) => compareRows(x, y, 'desc')).map((r) => r.name),
    ).toEqual(['dir', 'b', 'z']);
  });

  it('never treats two different names as the same row', () => {
    const composed = row('é', null);
    const decomposed = row('é', null);
    expect(composed.name.localeCompare(decomposed.name)).toBe(0);
    expect(compareRows(composed, decomposed, 'asc')).toBeGreaterThan(0);
    expect(compareRows(decomposed, composed, 'asc')).toBeLessThan(0);
    expect(compareRows(composed, composed, 'asc')).toBe(0);
  });

  it('puts a key after a null key, and a file after a folder', () => {
    expect(compareRows(row('a', 5), row('z', null), 'asc')).toBeGreaterThan(0);
    expect(compareRows(row('a', 1), row('z', 9, true), 'asc')).toBeGreaterThan(
      0,
    );
  });

  it('orders two null keys by name', () => {
    expect(compareRows(row('a', null), row('b', null), 'asc')).toBeLessThan(0);
  });

  it('compares text keys as text and numbers as numbers', () => {
    expect(compareRows(row('x', 9), row('y', 10), 'asc')).toBeLessThan(0);
    expect(compareRows(row('x', '.b'), row('y', '.a'), 'asc')).toBeGreaterThan(
      0,
    );
  });
});

describe('startAfter', () => {
  it('is the length when no row follows the cursor', () => {
    const rows = [row('a', null), row('b', null)];
    expect(startAfter(rows, row('b', null), 'asc')).toBe(2);
    expect(startAfter(rows, row('a', null), 'asc')).toBe(1);
  });
});

describe('listingView and the cursor', () => {
  it.each([
    ['md', '.md'],
    [' .MD ', '.md'],
    ['Files', 'files'],
    ['FOLDERS', 'folders'],
    ['', ''],
  ])('type %j normalises to %j', (type, expected) => {
    expect(listingView({ type }, 'd').type).toBe(expected);
  });

  it('defaults to name, ascending, unfiltered', () => {
    expect(listingView({}, 'd')).toMatchObject({
      sort: 'name',
      order: 'asc',
      name: '',
      type: '',
    });
  });

  it('round-trips a row under the same view', () => {
    const view = listingView({ sort: 'size', order: 'desc' }, 'd');
    const cursor = encodeCursor(row('a.md', 12), view);
    expect(decodeCursor(cursor, view)).toEqual(row('a.md', 12));
  });
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'listing-details-'));
afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A folder with one file of `size` bytes. */
function folderWith(name: string, size: number) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'f.txt'), 'x'.repeat(size));
  return { dir, entries: fs.readdirSync(dir, { withFileTypes: true }) };
}

const sizeIn = async (dir: string, entries: fs.Dirent[], now: number) =>
  (await folderDetails(dir, entries, 30, now)).get('f.txt')?.size;

describe('folderDetails', () => {
  it('looks sizes up again once the cache has expired', async () => {
    const { dir, entries } = folderWith('expiry', 1);
    expect(await sizeIn(dir, entries, 0)).toBe(1);
    fs.writeFileSync(path.join(dir, 'f.txt'), 'xx');
    expect(await sizeIn(dir, entries, 29_999)).toBe(1);
    expect(await sizeIn(dir, entries, 30_000)).toBe(2);
  });

  it('keeps at most 64 folders, dropping the oldest', async () => {
    const first = folderWith('oldest', 1);
    expect(await sizeIn(first.dir, first.entries, 0)).toBe(1);
    fs.writeFileSync(path.join(first.dir, 'f.txt'), 'xx');
    for (let i = 0; i < 64; i++) {
      const other = folderWith(`other-${String(i)}`, 1);
      await sizeIn(other.dir, other.entries, 0);
    }
    expect(await sizeIn(first.dir, first.entries, 0)).toBe(2);
  });

  it("drops a folder's own details when the folder itself changes", async () => {
    const { dir, entries } = folderWith('itself', 1);
    expect(await sizeIn(dir, entries, 0)).toBe(1);
    fs.writeFileSync(path.join(dir, 'f.txt'), 'xx');
    invalidateListing(dir);
    expect(await sizeIn(dir, entries, 0)).toBe(2);
  });

  it('gives a folder no size', async () => {
    const { dir } = folderWith('with-sub', 1);
    fs.mkdirSync(path.join(dir, 'sub'));
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const details = await folderDetails(dir, entries, 30, 0);
    expect(details.get('sub')?.size).toBeNull();
    expect(details.get('sub')?.mtimeMs).toEqual(expect.any(Number));
  });

  // Windows only: two spellings of one folder differ only in case there.
  it.skipIf(process.platform !== 'win32')(
    'drops a folder however its path is cased (Windows)',
    async () => {
      const { dir, entries } = folderWith('Cased', 1);
      expect(await sizeIn(dir, entries, 0)).toBe(1);
      fs.writeFileSync(path.join(dir, 'f.txt'), 'xx');
      invalidateListing(path.join(dir.toUpperCase(), 'F.TXT'));
      expect(await sizeIn(dir, entries, 0)).toBe(2);
    },
  );

  it('reports nulls for an entry it cannot read', async () => {
    const { dir, entries } = folderWith('gone', 1);
    fs.rmSync(path.join(dir, 'f.txt'));
    expect((await folderDetails(dir, entries, 30, 0)).get('f.txt')).toEqual({
      size: null,
      mtimeMs: null,
    });
  });
});
