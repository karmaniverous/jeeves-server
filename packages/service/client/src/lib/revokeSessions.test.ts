/**
 * What Revoke all sessions says it leaves working (T30, #351 T22 finding
 * 28): the download links MCP clients were given survive it until they
 * expire, as share links do, and Rotate share key ends them.
 */
import { describe, expect, it } from 'vitest';

import { revokeConsequences } from './revokeSessions';

describe('revokeConsequences', () => {
  it.each(['self', 'all'] as const)(
    'names download links among what %s leaves working until they expire',
    (target) => {
      const untouched = revokeConsequences(target).find((line) =>
        line.includes('untouched'),
      );
      expect(untouched).toContain('download links');
      expect(untouched).toContain('until they expire');
      expect(untouched).toContain('Rotate share key');
    },
  );
});
