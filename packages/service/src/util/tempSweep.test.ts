// @vitest-environment node
/**
 * The orphan sweep (Decisions 112, 114): it removes temporary siblings more than an hour old by modification time, files and a copy's folders alike, and nothing else; never one a running write or copy owns, however old it looks; a write sweeps its folder at most once an hour; the startup sweep also takes earlier versions' temporary names beside the server's own files.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { claimTempSibling, isTempSiblingName } from './tempSibling.js';
import {
  oldTempNameOf,
  SWEEP_AGE_MS,
  sweepFolder,
  sweepFolderSoon,
  sweepServerFolders,
} from './tempSweep.js';

let dir: string;
const NOW = 1_800_000_000_000;
const OLD = NOW - SWEEP_AGE_MS - 1000;
const YOUNG = NOW - SWEEP_AGE_MS + 1000;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'temp-sweep-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Make a file last modified at `at` (ms). */
function fileAt(name: string, at: number, folder = dir): string {
  const file = path.join(folder, name);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(file, 'x');
  fs.utimesSync(file, at / 1000, at / 1000);
  return file;
}

const names = (folder = dir) => fs.readdirSync(folder).sort();

describe('temporary sibling names', () => {
  it('names a temporary sibling beside its target', () => {
    const claim = claimTempSibling(path.join(dir, 'a.md'));
    expect(path.dirname(claim.path)).toBe(dir);
    expect(path.basename(claim.path)).toMatch(
      /^\.a\.md\.jeeves-tmp-[0-9a-f]{12}$/,
    );
    claim.release();
  });

  it.each([
    ['.a.md.jeeves-tmp-0123456789ab', true],
    ['.folder.jeeves-tmp-ab', true],
    ['a.md.jeeves-tmp-0123456789ab', false],
    ['.a.md.jeeves-tmp-', false],
    ['.a.md.jeeves-tmp-xyz', false],
    ['.a.md.0123456789ab.tmp', false],
    ['.jeeves-tmp-ab', false],
    // A case-only rename's parking name: the entry itself, never swept.
    ['.A.md.jeeves-tmp-keep-0123456789ab', false],
  ])('%s is a temporary sibling: %s', (name, is) => {
    expect(isTempSiblingName(name)).toBe(is);
  });
});

describe('sweepFolder', () => {
  it('removes old temporary files and folders, and only those', async () => {
    const oldFile = fileAt('.a.md.jeeves-tmp-aaaaaaaaaaaa', OLD);
    fileAt('.b.md.jeeves-tmp-bbbbbbbbbbbb', YOUNG);
    fileAt('a.md', OLD);
    fileAt('.hidden', OLD);
    fileAt('.a.md.0123456789ab.tmp', OLD);
    const oldCopy = path.join(dir, '.docs.jeeves-tmp-cccccccccccc');
    fileAt('deep.md', OLD, path.join(oldCopy, 'sub'));
    fs.utimesSync(oldCopy, OLD / 1000, OLD / 1000);

    expect((await sweepFolder(dir, NOW)).sort()).toEqual(
      [oldFile, oldCopy].sort(),
    );
    expect(names()).toEqual([
      '.a.md.0123456789ab.tmp',
      '.b.md.jeeves-tmp-bbbbbbbbbbbb',
      '.hidden',
      'a.md',
    ]);
  });

  it('never removes a temporary file a running write or copy owns, however old it looks', async () => {
    const claim = claimTempSibling(path.join(dir, 'big'));
    fileAt(path.basename(claim.path), OLD);
    expect(await sweepFolder(dir, NOW)).toEqual([]);
    expect(names()).toEqual([path.basename(claim.path)]);
    claim.release();
    expect(await sweepFolder(dir, NOW)).toEqual([claim.path]);
    expect(names()).toEqual([]);
  });

  it("removes an earlier version's temporary name only as a regular file", async () => {
    const isOld = (name: string) => name.endsWith('.tmp');
    const file = fileAt('a.json.tmp', OLD);
    const folder = path.join(dir, 'b.json.tmp');
    fileAt('inside.md', OLD, folder);
    fs.utimesSync(folder, OLD / 1000, OLD / 1000);
    expect(await sweepFolder(dir, NOW, isOld)).toEqual([file]);
    expect(names()).toEqual(['b.json.tmp']);
  });

  it('holds a claim made under another spelling of the folder', async () => {
    const real = path.join(dir, 'real');
    fs.mkdirSync(real);
    const link = path.join(dir, 'link');
    fs.symlinkSync(
      real,
      link,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    // A copy addressed through the link; the sweep reads the real folder.
    const claim = claimTempSibling(path.join(link, 'docs'));
    fileAt(path.basename(claim.path), OLD, real);
    expect(await sweepFolder(real, NOW)).toEqual([]);
    claim.release();
    expect(await sweepFolder(real, NOW)).toHaveLength(1);
  });

  it('finds nothing in a folder that is not there', async () => {
    expect(await sweepFolder(path.join(dir, 'gone'), NOW)).toEqual([]);
  });
});

describe('sweepFolderSoon', () => {
  it('sweeps a folder at most once an hour', async () => {
    fileAt('.a.md.jeeves-tmp-aaaaaaaaaaaa', OLD);
    const first = sweepFolderSoon(dir, NOW);
    expect(await first).toHaveLength(1);
    fileAt('.a.md.jeeves-tmp-bbbbbbbbbbbb', OLD);
    expect(sweepFolderSoon(dir, NOW + SWEEP_AGE_MS - 1)).toBeNull();
    // Another spelling of the same folder is the same folder.
    expect(sweepFolderSoon(path.join(dir, 'x', '..'), NOW + 1)).toBeNull();
    expect(names()).toEqual(['.a.md.jeeves-tmp-bbbbbbbbbbbb']);
    expect(await sweepFolderSoon(dir, NOW + SWEEP_AGE_MS)).toHaveLength(1);
    expect(names()).toEqual([]);
  });

  it('sweeps each folder on its own clock', async () => {
    const other = path.join(dir, 'other');
    fileAt('.a.md.jeeves-tmp-aaaaaaaaaaaa', OLD, other);
    await sweepFolderSoon(dir, NOW);
    expect(await sweepFolderSoon(other, NOW)).toHaveLength(1);
  });
});

describe('the startup sweep', () => {
  it("knows 3.17's temporary names of one file only", () => {
    const isOld = oldTempNameOf(path.join(dir, 'config+dev.json'));
    expect(isOld('.config+dev.json.0a1b2c3d4e5f.tmp')).toBe(true);
    expect(isOld('.configgdev.json.0a1b2c3d4e5f.tmp')).toBe(false);
    expect(isOld('.config+devxjson.0a1b2c3d4e5f.tmp')).toBe(false);
    expect(isOld('.other.json.0a1b2c3d4e5f.tmp')).toBe(false);
    expect(isOld('.config+dev.json.notes.tmp')).toBe(false);
    expect(isOld('x.config+dev.json.0a1b.tmp')).toBe(false);
  });

  it("removes old temporary files beside the server's own files, earlier names included", async () => {
    const logs = path.join(dir, 'logs');
    const creds = path.join(dir, 'creds');
    const sources = path.join(dir, 'sources');
    const config = fileAt('config.json', OLD);
    const log = fileAt('event-log.jsonl', OLD, logs);
    const gone = [
      fileAt('.config.json.jeeves-tmp-aaaaaaaaaaaa', OLD),
      fileAt('.config.json.0a1b2c3d4e5f.tmp', OLD),
      fileAt('.event-log.jsonl.0a1b2c3d4e5f.tmp', OLD, logs),
      fileAt('github-me-oauth2.json.tmp', OLD, creds),
      fileAt('.github-me-oauth2.json.jeeves-tmp-aaaaaaaaaaaa', OLD, creds),
      fileAt('abc123.json.4242.tmp', OLD, sources),
    ];
    fileAt('.config.json.0a1b2c3d4e5f.tmp', YOUNG, logs);
    fileAt('.notes.md.0a1b2c3d4e5f.tmp', OLD);
    fileAt('github-me-oauth2.json', OLD, creds);
    fileAt('notes.tmp', OLD, creds);
    fileAt('abc123.json', OLD, sources);

    const removed = await sweepServerFolders(
      {
        files: [config, log],
        folders: [
          { folder: creds, oldTemp: /-oauth2\.json\.tmp$/ },
          { folder: sources, oldTemp: /\.json\.\d+\.tmp$/ },
        ],
      },
      NOW,
    );
    expect(removed.sort()).toEqual(gone.sort());
    expect(names()).toEqual([
      '.notes.md.0a1b2c3d4e5f.tmp',
      'config.json',
      'creds',
      'logs',
      'sources',
    ]);
    expect(names(logs)).toEqual([
      '.config.json.0a1b2c3d4e5f.tmp',
      'event-log.jsonl',
    ]);
    expect(names(creds)).toEqual(['github-me-oauth2.json', 'notes.tmp']);
    expect(names(sources)).toEqual(['abc123.json']);
  });
});
