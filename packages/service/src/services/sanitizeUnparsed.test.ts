/**
 * The sanitizer fails closed when DOMPurify can't parse its input (from
 * 3.5.1 it returns `null` for that, e.g. malformed XHTML): nothing is
 * displayed, never the input.
 */

import type * as DOMPurifyModule from 'dompurify';
import { describe, expect, it, vi } from 'vitest';

vi.mock('dompurify', async (importOriginal) => {
  const real = await importOriginal<typeof DOMPurifyModule>();
  return {
    ...real,
    default: (window: Parameters<typeof real.default>[0]) => {
      const purify = real.default(window);
      purify.sanitize = (() => null) as unknown as typeof purify.sanitize;
      return purify;
    },
  };
});

const { sanitizeHtml, sanitizeSvg } = await import('./sanitize.js');

describe('when DOMPurify parses nothing', () => {
  it('sanitizeHtml answers an empty fragment', () => {
    expect(sanitizeHtml('<p>hello</p><script>x()</script>')).toBe('');
  });

  it('sanitizeSvg answers no SVG', () => {
    expect(sanitizeSvg('<svg><circle r="1"/></svg>')).toBe('');
  });
});
