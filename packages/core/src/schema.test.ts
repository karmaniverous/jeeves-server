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

describe('jeevesConfigSchema claude (spec 3.20 Design 2)', () => {
  it('leaves claude out when the config does', () => {
    expect(jeevesConfigSchema.parse(minimal).claude).toBeUndefined();
  });

  it('accepts every key', () => {
    const claude = {
      description: 'Project notes and specs.',
      orientationFile: '/srv/jeeves/orientation.md',
      privacyPolicyUrl: 'https://example.com/privacy',
      jeevesDir: '/usr/lib/node_modules/@karmaniverous/jeeves',
      pluginDir: '/srv/plugin',
      toolsDir: '/srv/tools',
      transcriptRoot: '/j/domains/claude',
    };
    expect(jeevesConfigSchema.parse({ ...minimal, claude }).claude).toEqual(
      claude,
    );
  });

  it('takes a description of at most 600 characters', () => {
    const parse = (description: string) =>
      jeevesConfigSchema.safeParse({ ...minimal, claude: { description } })
        .success;
    expect(parse('x'.repeat(600))).toBe(true);
    expect(parse('x'.repeat(601))).toBe(false);
    expect(parse('  ')).toBe(false);
  });

  it.each([
    { orientationFile: 'orientation.md' },
    { jeevesDir: 'relative/jeeves' },
    { pluginDir: './plugin' },
    { toolsDir: 'tools' },
    { privacyPolicyUrl: 'not a url' },
    { transcriptRoot: '' },
  ])('refuses %j', (claude) => {
    expect(jeevesConfigSchema.safeParse({ ...minimal, claude }).success).toBe(
      false,
    );
  });
});
