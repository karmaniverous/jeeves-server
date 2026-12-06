/**
 * Temporary siblings are unreachable (Decision 118): a browse path is refused as spelt and as it resolves on disk, a new entry may not take such a name, and a parked entry passes both.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { RootEntry } from '../util/platform.js';
import {
  isTempSiblingPath,
  requireReachable,
  requireUnreservedName,
} from './tempReach.js';

const TEMP = '.a.md.jeeves-tmp-0a1b';
let dir: string;
let roots: RootEntry[];
let rootId: string;

beforeEach(() => {
  dir = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-reach-')),
  );
  fs.writeFileSync(path.join(dir, TEMP), 'new');
  fs.writeFileSync(path.join(dir, 'a.md'), 'old');
  // On Windows the first segment is the drive; elsewhere a configured root.
  if (process.platform === 'win32') {
    rootId = `${dir[0].toLowerCase()}${dir.slice(2).replace(/\\/g, '/')}`;
    roots = [];
  } else {
    rootId = 'r';
    roots = [{ id: 'r', label: 'r', fsPath: dir }];
  }
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('isTempSiblingPath', () => {
  it('is true for a temporary sibling as spelt, with or without a leading slash', () => {
    expect([
      isTempSiblingPath(`${rootId}/${TEMP}`, roots),
      isTempSiblingPath(`/${rootId}/${TEMP}`, roots),
      isTempSiblingPath(`/${rootId}/${TEMP}/inner.md`, roots),
    ]).toEqual([true, true, true]);
  });

  it('is false for the file beside it, a parked entry and a missing path', () => {
    expect([
      isTempSiblingPath(`${rootId}/a.md`, roots),
      isTempSiblingPath(`${rootId}/.a.md.jeeves-tmp-keep-0a1b`, roots),
      isTempSiblingPath(`${rootId}/missing/x.md`, roots),
      isTempSiblingPath('no-such-root/x.md', roots),
    ]).toEqual([false, false, false, false]);
  });

  // A file link needs Developer Mode or a privilege on Windows.
  it.skipIf(process.platform === 'win32')(
    'is true for a link that resolves to one',
    () => {
      fs.symlinkSync(path.join(dir, TEMP), path.join(dir, 'link.md'));
      expect(isTempSiblingPath(`${rootId}/link.md`, roots)).toBe(true);
    },
  );
});

describe('requireReachable', () => {
  it('answers a temporary sibling as not found, and passes any other path', () => {
    expect(() => {
      requireReachable(`${rootId}/${TEMP}`, roots);
    }).toThrow(
      expect.objectContaining({
        statusCode: 404,
        code: 'SERVER_NOT_FOUND',
        message: 'Not found',
      }),
    );
    expect(() => {
      requireReachable(`${rootId}/a.md`, roots);
    }).not.toThrow();
  });
});

describe('requireUnreservedName', () => {
  it('refuses a temporary sibling name, naming it', () => {
    expect(() => {
      requireUnreservedName(TEMP.toUpperCase());
    }).toThrow(
      expect.objectContaining({
        statusCode: 400,
        code: 'SERVER_INVALID_REQUEST',
        message: `Name ".A.MD.JEEVES-TMP-0A1B" is reserved for the server's temporary files`,
      }),
    );
  });

  it('passes an ordinary name and a parked one', () => {
    expect(() => {
      requireUnreservedName('a.md');
      requireUnreservedName('.a.md.jeeves-tmp-keep-0a1b');
    }).not.toThrow();
  });
});
