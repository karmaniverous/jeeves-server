/**
 * Who may send events of their own (Decision 238): everyone in the config, whatever their scopes, unless the `deny` of their own entry covers `/event`. The scopes come from the config's own resolution, so the test holds the two together.
 */

import { describe, expect, it } from 'vitest';

import { resolveInsiders } from '../config/resolve.js';
import { maySendEvents } from './eventScope.js';

const ANN = 'ann@example.com';

/** Whether an insider with this entry may send. */
const may = (entry: object): boolean =>
  maySendEvents(
    {
      resolvedInsiders: resolveInsiders(
        { [ANN]: { seed: 'ann-seed-0123456789', ...entry } },
        { quiet: { deny: ['/event'] }, docs: { allow: ['/docs/**'] } },
      ),
    },
    ANN,
  );

describe('maySendEvents', () => {
  it.each([
    ['no scopes', {}],
    ['scopes that say nothing of /event', { scopes: ['docs'] }],
    ['a named scope that denies it', { scopes: ['quiet'] }],
    ['inline scopes that deny it', { scopes: { deny: ['/event'] } }],
    ['a deny of something else', { deny: ['/private/**'] }],
  ])('lets someone with %s send', (_name, entry) => {
    expect(may(entry)).toBe(true);
  });

  it.each([
    ['/event', { deny: ['/event'] }],
    ['everything', { deny: ['/**'] }],
    ['/event against their own allow', { allow: ['/**'], deny: ['/event'] }],
  ])('stops someone whose own entry denies %s', (_name, entry) => {
    expect(may(entry)).toBe(false);
  });

  it('stops someone who left the config', () => {
    expect(maySendEvents({ resolvedInsiders: [] }, ANN)).toBe(false);
  });
});
