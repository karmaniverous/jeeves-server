import { describe, expect, it } from 'vitest';

import {
  claimReminder,
  MAX_REMINDED,
  newReviewState,
  recordPush,
  recordReview,
  reviewCounts,
  reviewStateSchema,
} from './state.js';

const fresh = newReviewState('s1', '2026-12-15T10:00:00.000Z');

describe('review state', () => {
  it('starts valid, with nothing reviewed', () => {
    expect(reviewStateSchema.parse(fresh)).toEqual(fresh);
    expect(reviewCounts(fresh)).toBe(false);
    expect(reviewCounts(null)).toBe(false);
  });

  it('counts a review with no push', () => {
    expect(reviewCounts(recordReview(fresh))).toBe(true);
  });

  it('counts a review after a push', () => {
    expect(reviewCounts(recordReview(recordPush(fresh)))).toBe(true);
  });

  it('voids a review a push follows', () => {
    expect(reviewCounts(recordPush(recordReview(fresh)))).toBe(false);
  });

  it('orders events by a counter', () => {
    const state = recordPush(recordReview(recordPush(fresh)));
    expect(state).toMatchObject({ seq: 3, reviewedAt: 2, pushedAt: 3 });
  });

  it('claims a reminder once per pull request', () => {
    const once = claimReminder(fresh, 'u1');
    expect(once?.reminded).toEqual(['u1']);
    expect(claimReminder(once ?? fresh, 'u1')).toBeNull();
  });

  it(`keeps the last ${String(MAX_REMINDED)} pull requests reminded`, () => {
    let state = fresh;
    for (let i = 0; i <= MAX_REMINDED; i++)
      state = claimReminder(state, `u${String(i)}`) ?? state;
    expect(state.reminded).toHaveLength(MAX_REMINDED);
    expect(state.reminded[0]).toBe('u1');
    expect(reviewStateSchema.safeParse(state).success).toBe(true);
  });
});
