import { describe, expect, it } from 'vitest';

import * as errors from './errors.js';

describe('error classes', () => {
  it('format a %s message from its argument', () => {
    expect(new errors.NotFound('File not found').message).toBe(
      'File not found',
    );
  });

  it('format the archive size arguments', () => {
    expect(new errors.ArchiveTooLarge('2', '1').message).toBe(
      'Directory too large for archive export (2MB, max 1MB)',
    );
  });
});

describe('capArg', () => {
  it('returns a short value unchanged', () => {
    expect(errors.capArg('explode')).toBe('explode');
  });

  it('keeps a value of exactly the maximum', () => {
    const value = 'a'.repeat(errors.MESSAGE_ARG_MAX);
    expect(errors.capArg(value)).toBe(value);
  });

  it('cuts a longer value to the maximum with an ellipsis', () => {
    const capped = errors.capArg('a'.repeat(errors.MESSAGE_ARG_MAX + 1));
    expect(Array.from(capped)).toHaveLength(errors.MESSAGE_ARG_MAX);
    expect(capped.endsWith('a…')).toBe(true);
  });

  it('never splits a surrogate pair', () => {
    const capped = errors.capArg('😀'.repeat(errors.MESSAGE_ARG_MAX + 5));
    expect(Array.from(capped)).toHaveLength(errors.MESSAGE_ARG_MAX);
    expect(capped.endsWith('😀…')).toBe(true);
  });
});
