/**
 * Temporary sibling names: what the sweep may remove ({@link isTempSiblingName}, the exact name only) and what no request may reach ({@link hasTempSiblingName}, any spelling a file system could read as that name), with parked entries outside both.
 */

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  claimTempSibling,
  hasTempSiblingName,
  isClaimedTemp,
  isTempSiblingName,
  parkingSiblingOf,
} from './tempSibling.js';

describe('temporary sibling names', () => {
  it('claims a name both tests match, until it is released', () => {
    const claim = claimTempSibling(path.join('folder', 'a.md'));
    const name = path.basename(claim.path);
    expect(name).toMatch(/^\.a\.md\.jeeves-tmp-[0-9a-f]{12}$/);
    expect([isTempSiblingName(name), hasTempSiblingName(claim.path)]).toEqual([
      true,
      true,
    ]);
    expect(isClaimedTemp(claim.path)).toBe(true);
    claim.release();
    expect(isClaimedTemp(claim.path)).toBe(false);
  });

  it('parks under a name neither test matches', () => {
    const parked = parkingSiblingOf(path.join('folder', 'a.md'));
    expect(path.basename(parked)).toMatch(/^\.a\.md\.jeeves-tmp-keep-/);
    expect([
      isTempSiblingName(path.basename(parked)),
      hasTempSiblingName(parked),
    ]).toEqual([false, false]);
  });

  it.each([
    ['.a.md.jeeves-tmp-0a1b', true],
    ['j/docs/.a.md.jeeves-tmp-0a1b', true],
    ['j/.copy.jeeves-tmp-ff/inner.md', true],
    ['C:\\docs\\.a.md.jeeves-tmp-0a1b', true],
    ['.A.MD.JEEVES-TMP-0A1B', true],
    ['.a.md.jeeves-tmp-0a1b.', true],
    ['.a.md.jeeves-tmp-0a1b. .', true],
    ['.a.md.jeeves-tmp-0a1b::$DATA', true],
    ['.a.md.jeeves-tmp-keep-0a1b', false],
    ['.a.md.jeeves-tmp-', false],
    ['.a.md.jeeves-tmp-xyz', false],
    ['a.md.jeeves-tmp-0a1b', false],
    ['..jeeves-tmp-0a1b', false],
    ['.a.md.jeeves-tmp-0a1b.bak', false],
    ['j/docs/a.md', false],
    ['', false],
  ])('reads %j as a path to one: %j', (spelled, expected) => {
    expect(hasTempSiblingName(spelled)).toBe(expected);
  });

  it('lets the sweep match the exact name only', () => {
    expect(
      [
        '.a.md.jeeves-tmp-0a1b',
        '.A.MD.JEEVES-TMP-0A1B',
        '.a.md.jeeves-tmp-0a1b.',
        '.a.md.jeeves-tmp-keep-0a1b',
      ].map(isTempSiblingName),
    ).toEqual([true, false, false, false]);
  });
});
