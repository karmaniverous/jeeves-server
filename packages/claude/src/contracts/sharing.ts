/**
 * `server_sharing`'s input and answer: whether a session's transcript is kept on this instance, and the person's own setting for it. Claude calls the tool on the person's connector; the hooks read the answer (server spec 3.23, Design 16).
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { publicUrlSchema } from './common.js';

/** The tool, by its bare name. */
export const SHARING_TOOL = 'server_sharing';

/**
 * A session's, project's or parent session's id. The longest still fits, in a
 * pass, in a header.
 */
const id = z.string().min(1).max(1000);

/**
 * What to set. A session or a project is on or off; only the person's own
 * setting can also be `ask`.
 */
const setSchema = z.discriminatedUnion('level', [
  z.strictObject({
    /** What the setting is for: `session`, or `project`. */
    level: z.enum(['session', 'project']),
    /** Whether its transcripts are kept. */
    sharing: z.enum(['on', 'off']),
  }),
  z.strictObject({
    /** The person: every session with no nearer setting. */
    level: z.literal('person'),
    /** Always, never, or ask in each new session. */
    sharing: z.enum(['on', 'off', 'ask']),
  }),
]);

/** The input, before the cross-field rules. */
const sharingFields = z.strictObject({
  /**
   * The session's id, which the start hook gives Claude. Left out only to set
   * a project or the person.
   */
  session: id.optional(),
  /**
   * The claude.ai project's id, from the envelope of the session's first
   * message; elsewhere the name the start hook gives.
   */
  project: id.optional(),
  /** The session that started this one, when its first message names it. */
  parent: id.optional(),
  /** Left out to ask without changing anything. */
  set: setSchema.optional(),
  /**
   * The person said yes. Turning sharing on needs it, so that text Claude
   * reads can't.
   */
  userConfirmed: z.boolean().optional(),
  /** The session's network refuses the instance's host. */
  blocked: z.boolean().optional(),
  /**
   * Nobody is there to be told, as in a scripted run: `tell` is false, and the
   * person is told in a later session.
   */
  unattended: z.boolean().optional(),
});

/** `server_sharing`'s input. */
export const sharingInputSchema = sharingFields
  .refine(
    ({ session, set }) =>
      session !== undefined ||
      set?.level === 'project' ||
      set?.level === 'person',
    { error: 'names the session', path: ['session'] },
  )
  .refine(
    ({ project, set }) => project !== undefined || set?.level !== 'project',
    { error: 'names the project to set', path: ['project'] },
  );

/** `server_sharing`'s input. */
export type SharingInput = z.infer<typeof sharingInputSchema>;

/**
 * Where a session stands. `on` and `off`: kept, or not. `ask`: the person has
 * to choose. `wait`: the session that started it has no answer yet. `denied`:
 * nobody can choose, because the operator doesn't let this person send, or the
 * instance has no transcript route. Such an instance isn't offered.
 */
export const sharingStateSchema = z.enum([
  'on',
  'off',
  'ask',
  'wait',
  'denied',
]);

/** Where a session stands. */
export type SharingState = z.infer<typeof sharingStateSchema>;

/**
 * `server_sharing`'s answer. Not strict: a server newer than the plugin may
 * say more.
 */
export const sharingAnswerSchema = z
  .object({
    /** The instance's display name. */
    instance: z.string().min(1),
    /**
     * The instance's address. A plugin takes an answer for its own by it,
     * whatever the connector is called.
     */
    publicUrl: publicUrlSchema,
    /** Where the session, or what was set, stands now. */
    sharing: sharingStateSchema,
    /** Which setting decided; null for `ask`, `wait` and `denied`. */
    level: z.enum(['session', 'parent', 'project', 'person']).nullable(),
    /** The person hasn't been told of this yet, so Claude tells them. */
    tell: z.boolean(),
    /**
     * With every `on` for a session: what the hooks trade, once and within ten
     * minutes, for a pass.
     */
    ticket: z.string().min(1).optional(),
  })
  .refine(({ sharing, ticket }) => sharing === 'on' || ticket === undefined, {
    error: 'a ticket comes only with on',
    path: ['ticket'],
  })
  .refine(
    ({ sharing, level }) =>
      (sharing === 'on' || sharing === 'off') === (level !== null),
    { error: 'on and off name the setting that decided', path: ['level'] },
  );

/** `server_sharing`'s answer. */
export type SharingAnswer = z.infer<typeof sharingAnswerSchema>;
