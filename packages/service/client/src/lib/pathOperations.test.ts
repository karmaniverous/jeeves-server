/**
 * The web UI's operation helpers: browse-path arithmetic, the free names offered after a 409, what a dialog says from a preview (next-file-operations.md, Side effects the dialogs state) and where the browser goes afterwards.
 */
import { describe, expect, it } from 'vitest';

import {
  freeNameCandidates,
  joinPath,
  nameOf,
  operationConsequences,
  parentOf,
  pathAfter,
  readableSize,
} from './pathOperations';

const preview = (paths: string[], crossDrive = false) => ({
  dryRun: true as const,
  paths,
  entries: 1,
  bytes: 1536,
  crossDrive,
});

describe('paths', () => {
  it.each([
    ['r/a/b.md', 'r/a', 'b.md'],
    ['/r/a/', 'r', 'a'],
    ['r', '', 'r'],
  ])('%s: folder %j, name %j', (path, folder, name) => {
    expect([parentOf(path), nameOf(path)]).toEqual([folder, name]);
  });

  it('joins a folder and a name', () => {
    expect(joinPath('/r/a/', 'b.md')).toBe('r/a/b.md');
    expect(joinPath('', 'r')).toBe('r');
  });
});

describe('freeNameCandidates', () => {
  it('offers name (copy), then name (2), (3), …, keeping the extension', () => {
    expect(freeNameCandidates('a.md', 4)).toEqual([
      'a (copy).md',
      'a (2).md',
      'a (3).md',
      'a (4).md',
    ]);
  });

  it('keeps a folder or a dotfile whole', () => {
    expect(freeNameCandidates('docs', 2)).toEqual(['docs (copy)', 'docs (2)']);
    expect(freeNameCandidates('.env', 1)).toEqual(['.env (copy)']);
  });
});

describe('readableSize', () => {
  it.each([
    [0, '0 B'],
    [1023, '1023 B'],
    [1536, '1.5 KB'],
    [5 * 1024 * 1024, '5.0 MB'],
  ])('%d bytes: %s', (bytes, text) => {
    expect(readableSize(bytes)).toBe(text);
  });
});

describe('operationConsequences', () => {
  it('says a delete may not be recoverable and breaks share links', () => {
    expect(
      operationConsequences('delete', { ...preview(['/r/a']), entries: 3 }),
    ).toEqual([
      '/r/a and everything in it: 3 items (1.5 KB).',
      'It may not be recoverable: deleted items cannot be restored from here.',
      'Share links to /r/a will stop working.',
      'Search drops what goes, and metadata stored against it is lost.',
    ]);
  });

  it('names a single entry without "everything in it"', () => {
    expect(operationConsequences('delete', preview(['/r/a.md']))[0]).toBe(
      '/r/a.md: 1 item (1.5 KB).',
    );
  });

  it('says a copy breaks no links', () => {
    expect(operationConsequences('copy', preview(['/r/a', '/r/b']))).toEqual([
      '/r/a → /r/b: 1 item (1.5 KB).',
      'Search indexes the copy, which takes time for a large folder.',
    ]);
  });

  it('says a move breaks links, re-indexes and, across drives, copies every byte', () => {
    expect(
      operationConsequences('move', preview(['/r/a', '/s/a'], true)),
    ).toEqual([
      '/r/a → /s/a: 1 item (1.5 KB).',
      'Share links to /r/a will stop working.',
      'Search re-indexes what moved, which takes time for a large folder; metadata stored against the old path is lost.',
      'This move crosses drives: every byte is copied, then the source is deleted, which takes longer.',
    ]);
  });
});

describe('pathAfter', () => {
  it('opens the folder after a delete, the new path after a move or rename, and stays after a copy', () => {
    expect(pathAfter('delete', 'r/a/b.md', 'r/a/b.md')).toBe('r/a');
    expect(pathAfter('move', 'r/a.md', 's/a.md')).toBe('s/a.md');
    expect(pathAfter('rename', 'r/a.md', 'r/b.md')).toBe('r/b.md');
    expect(pathAfter('copy', 'r/a.md', 's/a.md')).toBeNull();
  });
});
