import { describe, expect, it } from 'vitest';

import { inRange } from './semverRange.js';

const RANGE = '>=3.20.0-0 <4.0.0';

describe('inRange', () => {
  it.each([
    ['3.20.0', RANGE, true],
    ['3.20.0-0', RANGE, true],
    ['3.20.0-rc.1', RANGE, true],
    ['3.21.4', RANGE, true],
    ['v3.25.0+build.7', RANGE, true],
    ['3.19.9', RANGE, false],
    ['3.20.0-', RANGE, null],
    ['4.0.0', RANGE, false],
    ['4.0.0-rc.1', RANGE, true],
    ['2.0.0', '>2.0.0', false],
    ['2.0.1', '>2.0.0', true],
    ['2.0.0', '<=2.0.0', true],
    ['2.0.1', '<=2.0.0', false],
    ['2.0.0', '2.0.0', true],
    ['2.0.0', '=2.0.1', false],
    ['5.1.0', '<1.0.0 || >=5.0.0', true],
    ['3.0.0', '<1.0.0 || >=5.0.0', false],
  ])('%s in %s: %s', (version, range, expected) => {
    expect(inRange(version, range)).toBe(expected);
  });

  it.each([
    ['1.0.0-alpha', '1.0.0-alpha.1', -1],
    ['1.0.0-alpha.1', '1.0.0-alpha.beta', -1],
    ['1.0.0-alpha.beta', '1.0.0-beta', -1],
    ['1.0.0-beta.2', '1.0.0-beta.11', -1],
    ['1.0.0-beta.11', '1.0.0-rc.1', -1],
    ['1.0.0-rc.1', '1.0.0', -1],
  ])('orders %s before %s', (low, high) => {
    expect(inRange(low, `<${high}`)).toBe(true);
    expect(inRange(high, `<${low}`)).toBe(false);
    expect(inRange(low, `=${low}`)).toBe(true);
  });

  it('reads an unreadable version or range as unknown', () => {
    expect(inRange('three', RANGE)).toBeNull();
    expect(inRange('3.20.0', '>=three')).toBeNull();
    expect(inRange('3.20.0', '')).toBeNull();
  });

  it('skips an unreadable set of a range', () => {
    expect(inRange('3.20.0', '>=x || >=3.0.0')).toBe(true);
    expect(inRange('2.0.0', '>=x || >=3.0.0')).toBe(false);
  });
});
