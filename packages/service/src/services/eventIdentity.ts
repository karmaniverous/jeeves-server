/**
 * The `identity` the server stamps on an insider's event (Decision 171, 181; plugin spec §4.13): the insider, the credential (`via`), the body's `client` when it has the shape `{ name, version }` (a claim, copied as is), and the insider whose email the body's `participant` gives (compared without case). Pure, over the configured insiders.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import type { ResolvedInsider } from '../config/types.js';

/** The credential an insider's event came with. */
export type EventVia = 'mcpKey' | 'grant';

/**
 * A body's `client` the server copies (the plugin contracts'
 * `copiedClientSchema`): exactly a name and a version, any strings.
 */
const copiedClientSchema = z.strictObject({
  name: z.string(),
  version: z.string(),
});

/** The stamp on an insider's event. */
export interface EventIdentity {
  /** The insider's email. */
  insider: string;
  /** The credential. */
  via: EventVia;
  /** The body's `client`, when it has the shape. */
  client?: z.infer<typeof copiedClientSchema>;
  /** The insider whose email the body's `participant` gives. */
  participant?: string;
}

/**
 * The insider a body's `participant` names, as configured.
 *
 * @param insiders - The configured insiders.
 * @param participant - The body's `participant`.
 * @returns Their email, or undefined.
 */
export function participantOf(
  insiders: readonly ResolvedInsider[],
  participant: unknown,
): string | undefined {
  if (typeof participant !== 'string') return undefined;
  const wanted = participant.toLowerCase();
  return insiders.find((ri) => ri.email.toLowerCase() === wanted)?.email;
}

/**
 * The identity to stamp on an insider's event.
 *
 * @param insiders - The configured insiders.
 * @param body - The body as sent (before the route's map).
 * @param insider - The insider who sent it.
 * @param via - The credential.
 * @returns The identity.
 */
export function eventIdentity(
  insiders: readonly ResolvedInsider[],
  body: Record<string, unknown>,
  insider: string,
  via: EventVia,
): EventIdentity {
  const client = copiedClientSchema.safeParse(body.client);
  const participant = participantOf(insiders, body.participant);
  return {
    insider,
    via,
    ...(client.success ? { client: client.data } : {}),
    ...(participant === undefined ? {} : { participant }),
  };
}
