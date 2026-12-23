/**
 * The runner proxy entries of the server catalog (Decision 28): the fixed set of jeeves-runner routes the server forwards (the 3.15.0 set, with enable and disable as `PATCH`), each with a fixed path and an opaque response so the runner's answers aren't re-described and strict response validation passes whatever the runner returns. Any other `/api/runner/*` path is no entry, so the server answers it 404 and never forwards it. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { access, INSIDER_ONLY, route } from './route.js';

/** The path field of the entries that address one runner job. */
const JOB = {
  /** Which job. */
  params: z.object({
    /**
     * The runner's job id; never `.`, `..`, a slash or a control character, so
     * its runner path stays `/jobs/<id>`.
     */
    id: z
      .string()
      .regex(/^(?!\.{1,2}$)[^/\\\p{Cc}]+$/u)
      .describe(
        'Runner job ID: not `.` or `..`, no `/` or `\\`, and no control characters.',
      ),
  }),
} as const;

/** Query of the job runs entry. */
const runsQuery = z.object({
  /**
   * How many of the newest runs to return. Left out, the server asks the runner
   * for 20.
   */
  limit: z.string().optional().describe('Maximum number of runs (default 20).'),
});

/** Whatever the runner answers. */
const runnerResponse = z.unknown();

/** What every runner entry that only reads shares. */
const RUNNER_READ = {
  /** Whatever the runner answers, passed on unchecked. */
  response: runnerResponse,
  ...access(INSIDER_ONLY, 'read'),
} as const;

/** What every runner entry that runs or changes a job shares. */
const RUNNER_WRITE = {
  /** Whatever the runner answers, passed on unchecked. */
  response: runnerResponse,
  ...access(INSIDER_ONLY, 'write'),
} as const;

/** The runner proxy entries. */
export const RUNNER_ENTRIES = [
  {
    ...route('runnerListJobs', 'GET', '/api/runner/jobs'),
    ...RUNNER_READ,
  },
  {
    ...route('runnerGetJob', 'GET', '/api/runner/jobs/:id'),
    ...JOB,
    ...RUNNER_READ,
  },
  {
    ...route('runnerListRuns', 'GET', '/api/runner/jobs/:id/runs'),
    ...JOB,
    /** How many runs to return. */
    query: runsQuery,
    ...RUNNER_READ,
  },
  {
    ...route('runnerRunJob', 'POST', '/api/runner/jobs/:id/run'),
    ...JOB,
    ...RUNNER_WRITE,
  },
  {
    ...route('runnerEnableJob', 'PATCH', '/api/runner/jobs/:id/enable'),
    ...JOB,
    ...RUNNER_WRITE,
  },
  {
    ...route('runnerDisableJob', 'PATCH', '/api/runner/jobs/:id/disable'),
    ...JOB,
    ...RUNNER_WRITE,
  },
  {
    ...route('runnerStatus', 'GET', '/api/runner/status'),
    ...RUNNER_READ,
  },
] as const;
