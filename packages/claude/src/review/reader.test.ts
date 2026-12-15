import { describe, expect, it } from 'vitest';

import { endCommand, endWord, newReader, take } from './reader.js';

describe('the reader', () => {
  it('records where a command starts and ends', () => {
    const reader = newReader('ab ; c', false);
    take(reader, 'a');
    take(reader, 'b');
    endWord(reader);
    reader.at += 1;
    endCommand(reader);
    expect(reader.commands).toEqual([{ words: ['ab'], start: 0, end: 3 }]);
    expect(reader.start).toBe(-1);
  });

  it('keeps an empty quoted word and drops an empty command', () => {
    const reader = newReader('""', false);
    endCommand(reader);
    take(reader, '', 2);
    endCommand(reader);
    expect(reader.commands).toEqual([{ words: [''], start: 0, end: 2 }]);
  });
});
