/**
 * `requireReturnable` reads nothing when `fileContent` is asked for neither `binary` nor `maxBytes` (Decision 49: HTTP callers without them see no change, and pay for no extra read); with either, it looks at the file's first bytes.
 *
 * @packageDocumentation
 */

import { describe, expect, it, vi } from 'vitest';

const readHead = vi.fn(() => Buffer.from('text'));
vi.mock('../../util/fileHead.js', () => ({
  readHead: (...a: unknown[]): unknown => readHead(...(a as [])),
}));

const { requireReturnable } = await import('./fileContentReading.js');

describe('requireReturnable', () => {
  it('reads nothing without binary or maxBytes', () => {
    readHead.mockClear();
    requireReturnable('/x/data.bin', 10, {});
    expect(readHead).not.toHaveBeenCalled();
  });

  it.each([{ binary: 'refuse' as const }, { maxBytes: 100 }])(
    'looks at the first bytes with %o',
    (query) => {
      readHead.mockClear();
      requireReturnable('/x/data.bin', 10, query);
      expect(readHead).toHaveBeenCalledOnce();
    },
  );
});
