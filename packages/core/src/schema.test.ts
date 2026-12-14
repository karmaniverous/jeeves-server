import { describe, expect, it } from 'vitest';

import { jeevesConfigSchema } from './schema.js';

const minimal = {
  chromePath: '/usr/bin/chromium',
  auth: { modes: ['keys'] },
  keys: { primary: 'a'.repeat(64) },
};

describe('jeevesConfigSchema trustProxyHeaders', () => {
  it('defaults to false', () => {
    expect(jeevesConfigSchema.parse(minimal).trustProxyHeaders).toBe(false);
  });

  it('accepts true', () => {
    expect(
      jeevesConfigSchema.parse({ ...minimal, trustProxyHeaders: true })
        .trustProxyHeaders,
    ).toBe(true);
  });

  it('rejects non-boolean values', () => {
    expect(
      jeevesConfigSchema.safeParse({ ...minimal, trustProxyHeaders: 'yes' })
        .success,
    ).toBe(false);
  });
});

describe('jeevesConfigSchema raw (Decision 187)', () => {
  it('leaves raw out when the config does', () => {
    expect(jeevesConfigSchema.parse(minimal).raw).toBeUndefined();
  });

  it('defaults trustedPaths to none', () => {
    expect(jeevesConfigSchema.parse({ ...minimal, raw: {} }).raw).toEqual({
      trustedPaths: [],
    });
  });

  it('keeps the globs as written, trimmed', () => {
    expect(
      jeevesConfigSchema.parse({
        ...minimal,
        raw: { trustedPaths: [' /j/apps/** ', 'j/site/*.html'] },
      }).raw,
    ).toEqual({ trustedPaths: ['/j/apps/**', 'j/site/*.html'] });
  });

  it.each([[['']], [['  ']], ['/j/apps/**'], [[7]], [['!/j/apps/private/**']]])(
    'refuses trustedPaths %j',
    (trustedPaths) => {
      expect(
        jeevesConfigSchema.safeParse({ ...minimal, raw: { trustedPaths } })
          .success,
      ).toBe(false);
    },
  );
});
