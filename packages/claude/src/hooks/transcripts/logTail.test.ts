import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { readLogTail } from './logTail.js';

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jeeves-log-tail-'));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** A log with this text. */
const log = async (name: string, text: string | Buffer): Promise<string> => {
  const path = join(dir, name);
  await writeFile(path, text);
  return path;
};

describe('readLogTail', () => {
  it(
    'reads complete lines with their byte offsets, a half-written line left',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A line that Claude Code is still writing is sent as half a line, and its rest is skipped.',
      },
    },
    async () => {
      const path = await log('a.jsonl', '{"a":"é"}\n{"b":2}\r\n{"c":');
      expect(await readLogTail(path, 0)).toEqual([
        { text: '{"a":"é"}', start: 0, end: 11 },
        { text: '{"b":2}', start: 11, end: 20 },
      ]);
      expect(await readLogTail(path, 11)).toEqual([
        { text: '{"b":2}', start: 11, end: 20 },
      ]);
      expect(await readLogTail(path, 20)).toEqual([]);
    },
  );
});
