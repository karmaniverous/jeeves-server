/**
 * `imageTypeOf`: the four image types `fileImage` returns, told by their first bytes, and nothing else (Decision 42).
 */

import { describe, expect, it } from 'vitest';

import { imageTypeOf } from './imageType.js';

const bytes = (...values: number[]) => Buffer.from(values);
const ascii = (text: string) => Buffer.from(text, 'latin1');

describe('imageTypeOf', () => {
  it.each([
    ['image/png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)],
    ['image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0)],
    ['image/gif', ascii('GIF87a....')],
    ['image/gif', ascii('GIF89a....')],
    ['image/webp', ascii('RIFF\x10\x00\x00\x00WEBPVP8 ')],
  ])('tells %s', (type, head) => {
    expect(imageTypeOf(head)).toBe(type);
  });

  it.each([
    [
      'a PNG signature cut short',
      bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a),
    ],
    ['a JPEG start without its third byte', bytes(0xff, 0xd8, 0x00)],
    ['GIF of another version', ascii('GIF88a')],
    ['RIFF that is not WebP', ascii('RIFF\x10\x00\x00\x00WAVEfmt ')],
    ['a PDF', ascii('%PDF-1.4\n')],
    ['an empty file', Buffer.alloc(0)],
  ])('refuses %s', (_name, head) => {
    expect(imageTypeOf(head)).toBeNull();
  });
});
