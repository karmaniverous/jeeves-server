import { describe, expect, it } from 'vitest';

import {
  isOAuthError,
  parseResource,
  parseScope,
  readParams,
  repeatedParam,
} from './requestParams.js';

describe('readParams', () => {
  it('keeps single values and drops empty ones (RFC 6749 §3.1)', () => {
    const params = readParams({ a: '1', b: '', c: ['3'], d: undefined });
    expect([...(params?.values ?? [])]).toEqual([
      ['a', '1'],
      ['c', '3'],
    ]);
    expect(params?.repeated).toEqual([]);
  });

  it('names repeated parameters, ignoring empty repeats', () => {
    const params = readParams({ a: ['1', '2'], b: ['1', ''] });
    expect(params?.repeated).toEqual(['a']);
    expect(params?.values.get('b')).toBe('1');
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['a string', 'a=1'],
    ['a list', ['a']],
    ['a number value', { a: 1 }],
    ['an object value', { a: { b: '1' } }],
    ['a list holding a number', { a: ['1', 2] }],
  ])('refuses %s', (_name, input) => {
    expect(readParams(input)).toBeUndefined();
  });
});

describe('repeatedParam', () => {
  it.each([
    ['code', 'code is repeated'],
    ['token_type_hint', 'token_type_hint is repeated'],
    ['x'.repeat(64), `${'x'.repeat(64)} is repeated`],
    ['x'.repeat(65), 'a parameter is repeated'],
    ['a"b', 'a parameter is repeated'],
    ['a b', 'a parameter is repeated'],
  ])('%j → %s', (name, text) => {
    expect(repeatedParam(name)).toBe(text);
  });
});

describe('parseScope', () => {
  it('is empty when omitted', () => {
    expect(parseScope(undefined)).toEqual([]);
  });

  it('splits and de-duplicates, keeping the order', () => {
    expect(parseScope('write offline_access write')).toEqual([
      'write',
      'offline_access',
    ]);
  });

  it.each([
    ['a double space', 'read  write'],
    ['a leading space', ' read'],
    ['a quote', 'read"'],
    ['a backslash', 'read\\'],
    ['a control character', 'read\twrite'],
  ])('refuses %s as invalid_scope', (_name, value) => {
    expect(parseScope(value)).toMatchObject({ error: 'invalid_scope' });
  });

  it('refuses a token outside the supported list', () => {
    expect(parseScope('read admin', ['read', 'write'])).toEqual({
      error: 'invalid_scope',
      error_description: 'unsupported scope: admin',
    });
    expect(parseScope('read write', ['read', 'write'])).toEqual([
      'read',
      'write',
    ]);
  });
});

describe('parseResource (RFC 8707)', () => {
  const resourceOf = (input: Record<string, unknown>) =>
    parseResource(readParams(input)!);

  it('is undefined when omitted', () => {
    expect(resourceOf({})).toBeUndefined();
  });

  it('keeps an absolute URI', () => {
    expect(resourceOf({ resource: 'https://f.example/mcp' })).toBe(
      'https://f.example/mcp',
    );
  });

  it.each([
    ['repeated', { resource: ['https://a.example/', 'https://b.example/'] }],
    ['relative', { resource: '/mcp' }],
    ['with a fragment', { resource: 'https://f.example/mcp#x' }],
  ])('refuses one %s as invalid_target', (_name, input) => {
    expect(resourceOf(input)).toMatchObject({ error: 'invalid_target' });
  });
});

describe('isOAuthError', () => {
  it('tells an error body from a value', () => {
    expect(isOAuthError({ error: 'invalid_request' })).toBe(true);
    expect(isOAuthError(['read'])).toBe(false);
    expect(isOAuthError('x')).toBe(false);
    expect(isOAuthError(undefined)).toBe(false);
  });
});
