import { describe, expect, it } from 'vitest';

import {
  deriveShareLink,
  expiryFromSetting,
  linkMenuFlags,
  shareDepthOptions,
} from './shareLinks';

describe('linkMenuFlags (#298)', () => {
  it('offers the Event link to admins only', () => {
    expect(linkMenuFlags(true, true).showEvent).toBe(true);
    expect(linkMenuFlags(false, true).showEvent).toBe(false);
  });

  it('offers the raw link for files, not directories', () => {
    expect(linkMenuFlags(false, true)).toEqual({
      showEvent: false,
      showRaw: true,
      isDirectory: false,
    });
    expect(linkMenuFlags(true, false)).toEqual({
      showEvent: true,
      showRaw: false,
      isDirectory: true,
    });
  });
});

const ORIGIN = 'https://jeeves.example.com';

describe('deriveShareLink (#279)', () => {
  const share = '/browse/j/docs/a.md?k=abc&exp=9';

  it('returns the absolute page URL', () => {
    expect(deriveShareLink(ORIGIN, share, 'page')).toBe(
      'https://jeeves.example.com/browse/j/docs/a.md?k=abc&exp=9',
    );
  });

  it('maps the page URL onto /api/raw/ and keeps the auth query', () => {
    expect(deriveShareLink(ORIGIN, share, 'raw')).toBe(
      'https://jeeves.example.com/api/raw/j/docs/a.md?k=abc&exp=9',
    );
  });

  it('only rewrites a leading /browse/ segment', () => {
    expect(deriveShareLink(ORIGIN, '/browse/j/browse/a.md?k=abc', 'raw')).toBe(
      'https://jeeves.example.com/api/raw/j/browse/a.md?k=abc',
    );
  });
});

describe('expiryFromSetting', () => {
  const NOW = 1_700_000_000_000;

  it.each([
    ['1h', 3_600_000],
    ['24h', 86_400_000],
    ['7d', 604_800_000],
    ['2w', 1_209_600_000],
    ['30D', 2_592_000_000],
  ])('counts %s from now', (setting, ms) => {
    expect(expiryFromSetting(setting, NOW)).toBe(String(NOW + ms));
  });

  it.each(['', 'never', '5m', 'h', '1.5h'])('gives none for %j', (setting) => {
    expect(expiryFromSetting(setting, NOW)).toBeUndefined();
  });

  it('counts from the current time by default', () => {
    const before = Date.now();
    const exp = Number(expiryFromSetting('1h'));
    expect(exp).toBeGreaterThanOrEqual(before + 3_600_000);
    expect(exp).toBeLessThanOrEqual(Date.now() + 3_600_000);
  });
});

describe('shareDepthOptions', () => {
  it('sends depth and dirs for a document', () => {
    expect(shareDepthOptions({ depth: 2, dirs: true })).toEqual({
      depth: 2,
      dirs: true,
    });
  });

  it('omits a zero depth and unset dirs for a document', () => {
    expect(shareDepthOptions({ depth: 0, dirs: false })).toEqual({});
  });

  it('sends neither for a directory, so UI directory shares are plain', () => {
    expect(shareDepthOptions({ depth: 3, dirs: true }, true)).toEqual({});
  });
});
