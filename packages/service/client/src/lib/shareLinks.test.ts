import { describe, expect, it } from 'vitest';

import { expiryFromSetting } from './shareLinks';

describe('expiryFromSetting', () => {
  const NOW = 1_700_000_000_000;

  it.each([
    ['1h', 3_600_000],
    ['24h', 86_400_000],
    ['7d', 604_800_000],
    ['2w', 1_209_600_000],
    ['30D', 2_592_000_000],
  ])(
    'counts %s from now',
    {
      meta: {
        harm: 'access',
        catches: 'A link that should end after some days never does.',
      },
    },
    (setting, ms) => {
      expect(expiryFromSetting(setting, NOW)).toBe(String(NOW + ms));
    },
  );
});
