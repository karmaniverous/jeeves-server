/**
 * Stored event bodies are capped at a byte budget, never splitting a
 * character, and record the original length when truncated.
 */

import { describe, expect, it } from 'vitest';

import { MAX_STORED_BODY_BYTES } from '../config/types.js';
import { storedBody } from './eventBody.js';

describe('storedBody', () => {
  it('keeps bodies up to the cap untouched', () => {
    expect(storedBody('{"a":1}')).toEqual({ bodyPreview: '{"a":1}' });
  });

  it('truncates bodies over the cap and records the original length', () => {
    const json = JSON.stringify({ data: 'x'.repeat(MAX_STORED_BODY_BYTES) });
    const stored = storedBody(json);
    expect(stored.truncated).toBe(true);
    expect(stored.originalBytes).toBe(Buffer.byteLength(json));
    expect(Buffer.byteLength(stored.bodyPreview ?? '')).toBe(
      MAX_STORED_BODY_BYTES,
    );
  });

  it('never splits a multi-byte character at the cap', () => {
    const stored = storedBody('ab\u00e9', 3);
    expect(stored).toEqual({
      bodyPreview: 'ab',
      truncated: true,
      originalBytes: 4,
    });
  });
});
