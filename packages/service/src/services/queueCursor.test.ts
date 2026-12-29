import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cursorAt, resolveCursor, writeCursor } from './queueCursor.js';

let dir: string;
let queue: string;
let cursor: string;

const line = (n: number) =>
  `{"event":"e${String(n)}","pad":"${'x'.repeat(40)}"}\n`;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cursor-'));
  queue = path.join(dir, 'q.jsonl');
  cursor = `${queue}.cursor`;
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('resolveCursor', () => {
  beforeEach(() => {
    fs.writeFileSync(queue, line(1) + line(2));
  });

  it(
    'reads a legacy integer cursor',
    {
      meta: {
        harm: 'unwanted-run',
        catches:
          'After an update from an old version, every past event runs again.',
      },
    },
    () => {
      fs.writeFileSync(cursor, `${String(line(1).length)}\n`);
      expect(resolveCursor(queue, cursor)).toEqual({
        offset: line(1).length,
        outcome: 'ok',
      });
    },
  );
});

describe('writeCursor', () => {
  it(
    'leaves the previous cursor intact when the write fails',
    {
      meta: {
        harm: 'unwanted-run',
        catches:
          'A write that fails destroys the marker, so events run again or are skipped.',
      },
    },
    () => {
      fs.writeFileSync(queue, line(1));
      writeCursor(cursor, cursorAt(queue, 0));
      const before = fs.readFileSync(cursor, 'utf8');
      vi.spyOn(fs, 'writeFileSync').mockImplementationOnce(() => {
        throw new Error('ENOSPC');
      });
      expect(() => {
        writeCursor(cursor, cursorAt(queue, line(1).length));
      }).toThrow('ENOSPC');
      expect(fs.readFileSync(cursor, 'utf8')).toBe(before);
      expect(resolveCursor(queue, cursor)).toEqual({
        offset: 0,
        outcome: 'ok',
      });
    },
  );
});
