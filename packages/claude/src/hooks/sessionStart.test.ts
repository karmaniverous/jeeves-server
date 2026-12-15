import { describe, expect, it } from 'vitest';

import { planSessionStart } from './sessionStart.js';
import { newState } from './state/store.js';

const T0 = '2026-12-15T01:00:00.000Z';
const T1 = '2026-12-15T02:00:00.000Z';
const fresh = newState(
  { sessionId: 's', cwd: '/w', decideShare: () => false },
  T0,
);
const claimed = {
  ...fresh,
  claims: { sessionStart: { version: '0.1.0', at: T0 } },
};

describe('planSessionStart', () => {
  it.each(['startup', 'clear', 'fork', undefined])(
    'claims an unclaimed session and does everything, on %s',
    (source) => {
      expect(planSessionStart(fresh, source, '0.2.0', T1)).toEqual({
        ground: true,
        once: true,
        state: {
          ...fresh,
          claims: { sessionStart: { version: '0.2.0', at: T1 } },
        },
      });
    },
  );

  it('does nothing in a session another copy claimed', () => {
    expect(planSessionStart(claimed, 'startup', '0.2.0', T1)).toEqual({
      ground: false,
      once: false,
      state: null,
    });
  });

  it.each(['compact', 'resume'])(
    're-adds only the grounding note on %s, claimed or not',
    (source) => {
      const expected = { ground: true, once: false, state: null };
      expect(planSessionStart(claimed, source, '0.2.0', T1)).toEqual(expected);
      expect(planSessionStart(fresh, source, '0.2.0', T1)).toEqual(expected);
    },
  );
});
