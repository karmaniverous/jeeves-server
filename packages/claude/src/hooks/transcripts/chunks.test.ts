import { describe, expect, it } from 'vitest';

import { utf8Bytes } from '../../contracts/common.js';
import { type ChunkBase, planChunks } from './chunks.js';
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

describe('planChunks', () => {
  it(
    'starts a new chunk before the limit, every body below it',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A long conversation is put in one request that the server refuses, so none of it is saved.',
      },
    },
    () => {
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
    },
  );

  it(
    "sends a line too long for a chunk in parts, each with the line's offsets",
    {
      meta: {
        harm: 'data-loss',
        catches: 'A message too long for one request is cut off or never sent.',
      },
    },
    () => {
      const limit = 1200;
      const long = `{"text":"${'é'.repeat(1000)}"}`;
      const units = planChunks(
        lines(['{"a":1}', long, '{"b":2}']),
        BASE,
        limit,
      );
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
    },
  );
});
