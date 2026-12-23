/**
 * The system status entry of the server catalog (`systemStatus`, Decision 76, #325): the health of every part of the Jeeves instance in one reply, for admins. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { access, INSIDER_ONLY, route } from './route.js';

/** The components `systemStatus` reports, in display order. */
export const SYSTEM_COMPONENTS = [
  'server',
  'watcher',
  'qdrant',
  'runner',
  'meta',
  'openclaw',
] as const;

/** A component's state. */
export const componentStateSchema = z
  .enum(['up', 'degraded', 'down', 'unknown'])
  .describe(
    'up; degraded (it runs but reports a problem); down (unreachable or answering an error); unknown (what reports it is down)',
  );

/** One component's health. */
export const componentStatusSchema = z.object({
  /** Component name. */
  name: z.enum(SYSTEM_COMPONENTS),
  /** Its state. */
  state: componentStateSchema,
  /** Version it reports, when known. */
  version: z.string().optional(),
  /** Short descriptions of what is wrong; empty when nothing is. */
  problems: z.array(z.string()),
  /** Since when it has been failing (ISO), when it says. */
  failingSince: z.string().optional(),
});

/** `systemStatus` response. */
export const systemStatusResponseSchema = z.object({
  /** When the checks ran (ISO). */
  checkedAt: z.string(),
  /** Every component, in display order. */
  components: z.array(componentStatusSchema),
});

/** The system entries. */
export const SYSTEM_ENTRIES = [
  {
    ...route('systemStatus', 'GET', '/api/system-status'),
    /**
     * Every component's state from one round of checks. A component that is
     * down is reported, not an error.
     */
    response: systemStatusResponseSchema,
    ...access(INSIDER_ONLY, 'read'),
  },
] as const;
