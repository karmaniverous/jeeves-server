/**
 * The departure modules merge into one list only when no scenario is
 * listed twice (T30, #351 finding 21): an object spread let a later
 * module's entry silently replace an earlier one's `allowedBy`.
 */

import { describe, expect, it } from 'vitest';

import { mergeDepartures } from './departures.js';
import type { WireDeparture } from './departuresCommon.js';

const departure = (allowedBy: string): WireDeparture => ({
  before: 'before',
  allowedBy,
  status: 200,
  recordSha256: '0'.repeat(64),
  guides: ['3.18'],
});

describe('mergeDepartures', () => {
  it('merges modules whose scenarios differ', () => {
    expect(
      mergeDepartures([{ a: departure('x') }, { b: departure('y') }]),
    ).toEqual({ a: departure('x'), b: departure('y') });
  });

  it('refuses a scenario two modules list', () => {
    expect(() =>
      mergeDepartures([{ a: departure('x') }, { a: departure('y') }]),
    ).toThrow('Wire departure listed twice: a');
  });
});
