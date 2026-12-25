/**
 * What Revoke all sessions says it leaves working (T30, #351 T22 finding
 * 28): the download links MCP clients were given survive it until they
 * expire, as share links do, and Rotate share key ends them.
 */
import { describe, expect, it } from 'vitest';

import { revokeConsequences, revokeSuccessMessage } from './revokeSessions';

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

  it.each(['self', 'all'] as const)(
    'says %s disconnects the apps connected without a key (spec 3.19 §5.4)',
    (target) => {
      expect(
        revokeConsequences(target).some((line) =>
          /connected .*without a key.* disconnected/.test(line),
        ),
      ).toBe(true);
    },
  );

  it.each(['self', 'all'] as const)(
    'says %s leaves only the MCP-key download links working, not those of the apps it disconnects',
    (target) => {
      const untouched = revokeConsequences(target).find((line) =>
        line.includes('untouched'),
      );
      expect(untouched).toMatch(
        /download links to files minted with (your )?MCP keys? are untouched/,
      );
    },
  );
});

describe('where the Revoke all sessions texts send you (Decision 212)', () => {
  it.each(['self', 'all'] as const)(
    'to the Connect page for the new MCP key, once %s is done',
    (target) => {
      expect(revokeSuccessMessage(target)).toContain('from the Connect page');
    },
  );

  it('to the Connect page for the apps you connected', () => {
    expect(revokeConsequences('self').join('\n')).toContain(
      'Connected apps, on the Connect page',
    );
  });
});
