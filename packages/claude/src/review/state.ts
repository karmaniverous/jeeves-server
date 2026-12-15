/**
 * The PR review hooks' per-session state (Claude plugin spec Decision 72), schema-first: a counter that orders the session's reviews and pushes, the last of each, and the pull requests already reminded of. A review counts while no push follows it. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/** At most this many pull requests are remembered as reminded. */
export const MAX_REMINDED = 100;

/** One session's state, version 1. */
export const reviewStateSchema = z.strictObject({
  v: z.literal(1),
  sessionId: z.string().min(1),
  /** When the state last changed, ISO. */
  updatedAt: z.string().min(1),
  /** The last event's number; each review or push takes the next. */
  seq: z.number().int().nonnegative(),
  /** The last review's number, or `null` before the first. */
  reviewedAt: z.number().int().positive().nullable(),
  /** The last push's number, or `null` before the first. */
  pushedAt: z.number().int().positive().nullable(),
  /** The pull requests reminded of, oldest first. */
  reminded: z.array(z.string().min(1)).max(MAX_REMINDED),
});

/** One session's state. */
export type ReviewState = z.infer<typeof reviewStateSchema>;

/**
 * A new session's state.
 *
 * @param sessionId - The session.
 * @param now - The time, ISO.
 * @returns The state: nothing reviewed, pushed or reminded.
 */
export const newReviewState = (
  sessionId: string,
  now: string,
): ReviewState => ({
  v: 1,
  sessionId,
  updatedAt: now,
  seq: 0,
  reviewedAt: null,
  pushedAt: null,
  reminded: [],
});

/**
 * Records a run of the review skill.
 *
 * @param state - The state.
 * @returns The state with a review after everything so far.
 */
export const recordReview = (state: ReviewState): ReviewState => ({
  ...state,
  seq: state.seq + 1,
  reviewedAt: state.seq + 1,
});

/**
 * Records a push.
 *
 * @param state - The state.
 * @returns The state with a push after everything so far.
 */
export const recordPush = (state: ReviewState): ReviewState => ({
  ...state,
  seq: state.seq + 1,
  pushedAt: state.seq + 1,
});

/**
 * Whether a review counts: one ran, and no push came after it.
 *
 * @param state - The state, or `null` when the session has none.
 * @returns Whether a pull request may go ready.
 */
export const reviewCounts = (state: ReviewState | null): boolean =>
  state?.reviewedAt != null &&
  (state.pushedAt === null || state.reviewedAt > state.pushedAt);

/**
 * Claims the reminder for a pull request.
 *
 * @param state - The state.
 * @param url - The pull request.
 * @returns The state with it claimed, or `null` when it already was.
 */
export const claimReminder = (
  state: ReviewState,
  url: string,
): ReviewState | null =>
  state.reminded.includes(url)
    ? null
    : { ...state, reminded: [...state.reminded, url].slice(-MAX_REMINDED) };
