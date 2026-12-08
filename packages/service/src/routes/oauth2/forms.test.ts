import { describe, expect, it } from 'vitest';

import { parseForm } from './forms.js';

describe('parseForm', () => {
  it('reads one value per name, decoded', () => {
    expect(parseForm('a=1&b=x+y&c=%2F')).toEqual({ a: '1', b: 'x y', c: '/' });
  });

  it('keeps every value of a repeated name, for the parsers to refuse', () => {
    expect(parseForm('a=1&a=2&a=3&b=')).toEqual({ a: ['1', '2', '3'], b: '' });
  });

  it('reads an empty body as no fields', () => {
    expect(parseForm('')).toEqual({});
  });
});
