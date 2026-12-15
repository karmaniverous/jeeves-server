import { describe, expect, it } from 'vitest';

import { utf8Bytes } from '../../contracts/common.js';
import { transcriptChunkSchema } from '../../contracts/transcriptChunk.js';
import {
  charJsonBytes,
  type ChunkBase,
  fragments,
  planChunks,
} from './chunks.js';
import type { LogLine } from './logTail.js';

const BASE: ChunkBase = {
  type: 'jeeves.claude.transcript',
  v: 1,
  sessionId: 's1',
  agentId: null,
  participant: null,
  cwd: '/w',
  keyVia: 'local',
  client: { name: 'jeeves-example-com', version: '0.1.0+abcdef12' },
};

/** Lines laid end to end from `start`, each followed by a newline. */
const lines = (texts: string[], start = 0): LogLine[] => {
  let at = start;
  return texts.map((text) => {
    const line = { text, start: at, end: at + utf8Bytes(text) + 1 };
    at = line.end;
    return line;
  });
};

/** A chunk with no lines, measured as the planner measures it. */
const emptyBytes = (): number =>
  utf8Bytes(
    JSON.stringify({
      ...BASE,
      offset: Number.MAX_SAFE_INTEGER,
      endOffset: Number.MAX_SAFE_INTEGER,
      lines: [],
      part: { index: Number.MAX_SAFE_INTEGER, of: Number.MAX_SAFE_INTEGER },
      final: false,
    }),
  );

describe('charJsonBytes', () => {
  it.each([
    ['a', 1],
    ['"', 2],
    ['\\', 2],
    ['\n', 2],
    ['\t', 2],
    ['\u0001', 6],
    ['\ud800', 6],
    ['é', 2],
    ['€', 3],
    ['😀', 4],
  ])('measures %j as JSON.stringify writes it', (char, bytes) => {
    expect(charJsonBytes(char)).toBe(bytes);
    expect(charJsonBytes(char)).toBe(utf8Bytes(JSON.stringify(char)) - 2);
  });
});

describe('fragments', () => {
  it('cuts within the room, never inside a character', () => {
    expect(fragments('ab"c😀d', 3)).toEqual(['ab', '"c', '😀', 'd']);
    expect(fragments('😀😀', 3)).toEqual(['😀', '😀']);
    expect(fragments('', 5)).toEqual([]);
  });
});

describe('planChunks', () => {
  it('puts lines that fit into one chunk with their offsets', () => {
    const units = planChunks(lines(['{"a":1}', '{"b":2}'], 100), BASE);
    expect(units).toEqual([
      {
        endOffset: 116,
        chunks: [
          {
            ...BASE,
            offset: 100,
            endOffset: 116,
            lines: ['{"a":1}', '{"b":2}'],
            part: null,
            final: false,
          },
        ],
      },
    ]);
    expect(planChunks([], BASE)).toEqual([]);
  });

  it('starts a new chunk before the limit, every body below it', () => {
    const limit = 2000;
    const texts = Array.from(
      { length: 30 },
      (_, i) => `"${'x'.repeat(90)}${String(i)}"`,
    );
    const units = planChunks(lines(texts), BASE, limit);
    expect(units.length).toBeGreaterThan(1);
    const all = units.flatMap((unit) => unit.chunks);
    for (const chunk of all)
      expect(utf8Bytes(JSON.stringify(chunk))).toBeLessThan(limit);
    expect(all.flatMap((chunk) => chunk.lines)).toEqual(texts);
    for (let i = 1; i < all.length; i++)
      expect(all[i].offset).toBe(all[i - 1].endOffset);
  });

  it('fills a chunk up to the byte below the limit', () => {
    const empty = emptyBytes();
    // Two lines of one byte each are counted as `"a",` and `"b",`: 8 bytes,
    // so the body may take empty + 8 when the limit is one more.
    expect(planChunks(lines(['a', 'b']), BASE, empty + 9)).toHaveLength(1);
    expect(planChunks(lines(['a', 'b']), BASE, empty + 8)).toHaveLength(2);
  });

  it("sends a line too long for a chunk in parts, each with the line's offsets", () => {
    const limit = 1200;
    const long = `{"text":"${'é'.repeat(1000)}"}`;
    const units = planChunks(lines(['{"a":1}', long, '{"b":2}']), BASE, limit);
    expect(units).toHaveLength(3);
    const [before, parts, after] = units;
    expect(before.chunks[0].lines).toEqual(['{"a":1}']);
    expect(after.chunks[0].lines).toEqual(['{"b":2}']);
    expect(parts.chunks.length).toBeGreaterThan(1);
    expect(parts.chunks.map((chunk) => chunk.lines[0]).join('')).toBe(long);
    expect(parts.endOffset).toBe(after.chunks[0].offset);
    parts.chunks.forEach((chunk, index) => {
      expect(chunk.part).toEqual({ index, of: parts.chunks.length });
      expect(chunk.offset).toBe(before.endOffset);
      expect(chunk.endOffset).toBe(parts.endOffset);
      expect(utf8Bytes(JSON.stringify(chunk))).toBeLessThan(limit);
    });
  });

  it('fills each part up to the room a line has', () => {
    const limit = 1200;
    const room = limit - 1 - emptyBytes();
    const [unit] = planChunks(lines(['x'.repeat(3000)]), BASE, limit);
    // A part's one line takes its quotes and, as counted, a comma.
    expect(unit.chunks[0].lines[0]).toHaveLength(room - 3);
  });

  it('makes chunks the contract accepts at the real limit', () => {
    const big = 'z'.repeat(600 * 1024);
    for (const unit of planChunks(lines([big, big, '"q"']), BASE))
      for (const chunk of unit.chunks)
        expect(transcriptChunkSchema.safeParse(chunk).success).toBe(true);
  });
});
