// @vitest-environment node
/**
 * Active document types (Decision 51): HTML, XHTML, SVG and XML, whatever
 * their parameters or case, are sandboxed; nothing else is.
 */

import { describe, expect, it } from 'vitest';

import { isActiveType, sandboxHeaders } from './activeContent.js';

describe('isActiveType', () => {
  it.each([
    'text/html; charset=utf-8',
    'application/xhtml+xml',
    'image/svg+xml',
    'Text/XML; charset=utf-8',
    ' application/xml',
  ])('%s is active', (type) => {
    expect(isActiveType(type)).toBe(true);
  });

  it.each([
    'text/plain; charset=utf-8',
    'application/json',
    'image/png',
    'application/pdf',
    'text/htmlx',
    'application/octet-stream',
  ])('%s is not', (type) => {
    expect(isActiveType(type)).toBe(false);
  });
});

describe('sandboxHeaders', () => {
  it('sandboxes an active type and adds nothing to another', () => {
    expect(sandboxHeaders('image/svg+xml')).toEqual({
      'x-content-type-options': 'nosniff',
      'content-security-policy': 'sandbox',
    });
    expect(sandboxHeaders('image/png')).toEqual({});
  });

  it('keeps only nosniff for a trusted active type (Decision 187)', () => {
    expect(sandboxHeaders('text/html; charset=utf-8', true)).toEqual({
      'x-content-type-options': 'nosniff',
    });
    expect(sandboxHeaders('image/png', true)).toEqual({});
  });
});
