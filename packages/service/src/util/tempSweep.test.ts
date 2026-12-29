import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { claimTempSibling } from './tempSibling.js';
import { SWEEP_AGE_MS, sweepFolder } from './tempSweep.js';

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

describe('sweepFolder', () => {
  it(
    'removes old temporary files and folders, and only those',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The clean-up of leftovers deletes files that people named themselves.',
      },
    },
    async () => {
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
    },
  );

  it(
    'never removes a temporary file a running write or copy owns, however old it looks',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The clean-up of leftovers deletes a file that is being written.',
      },
    },
    async () => {
      const claim = claimTempSibling(path.join(dir, 'big'));
      fileAt(path.basename(claim.path), OLD);
      expect(await sweepFolder(dir, NOW)).toEqual([]);
      expect(names()).toEqual([path.basename(claim.path)]);
      claim.release();
      expect(await sweepFolder(dir, NOW)).toEqual([claim.path]);
      expect(names()).toEqual([]);
    },
  );
});
