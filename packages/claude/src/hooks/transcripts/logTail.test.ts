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
  it('reads complete lines with their byte offsets, a half-written line left', async () => {
    const path = await log('a.jsonl', '{"a":"é"}\n{"b":2}\r\n{"c":');
    expect(await readLogTail(path, 0)).toEqual([
      { text: '{"a":"é"}', start: 0, end: 11 },
      { text: '{"b":2}', start: 11, end: 20 },
    ]);
    expect(await readLogTail(path, 11)).toEqual([
      { text: '{"b":2}', start: 11, end: 20 },
    ]);
    expect(await readLogTail(path, 20)).toEqual([]);
  });

  it('reads nothing from a log shorter than the offset, and null for none', async () => {
    const path = await log('b.jsonl', 'x\n');
    expect(await readLogTail(path, 100)).toEqual([]);
    expect(await readLogTail(join(dir, 'gone.jsonl'), 0)).toBeNull();
  });

  it('stops at the first block past maxBytes, but reads one long line whole', async () => {
    const short = 'a\n'.repeat(1.5 * 1024 * 1024);
    const shortPath = await log('c.jsonl', short);
    expect(await readLogTail(shortPath, 0, 10)).toHaveLength(512 * 1024);
    const line = 'y'.repeat(1.5 * 1024 * 1024);
    const path = await log('e.jsonl', `${line}\nz\n`);
    const all = await readLogTail(path, 0, 10);
    expect(all?.map((l) => l.text)).toEqual([line, 'z']);
  });

  it('keeps a character split across reads whole', async () => {
    const pad = 'p'.repeat(1024 * 1024 - 1);
    const path = await log('d.jsonl', `${pad}é\n`);
    expect((await readLogTail(path, 0))?.[0].text.endsWith('é')).toBe(true);
  });

  it('passes on an error other than a missing log', async () => {
    // A path Node refuses on every platform. Windows answers ENOENT for a
    // path below a file, and opens a folder and reports it empty, so it is
    // never read.
    const file = await log('f.jsonl', 'x\n');
    await expect(readLogTail(`${file}\0`, 0)).rejects.toMatchObject({
      code: 'ERR_INVALID_ARG_VALUE',
    });
  });
});
