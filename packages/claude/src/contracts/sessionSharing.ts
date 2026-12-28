/**
 * The file the instances' plugins share about one session (`~/.claude/jeeves/sessions/<session_id>.json`): which of them are there, what each instance answered, and the one that gets the transcript (server spec 3.23, Design 14).
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { isoSchema } from './common.js';
import { sharingAnswerSchema } from './sharing.js';

const answerFields = sharingAnswerSchema.shape;

/** One instance's plugin in the session. */
export const sharingInstanceSchema = z.looseObject({
  /** The instance's display name. */
  name: z.string().min(1),
  /** This machine's own setting for it is on: that counts as always. */
  always: z.boolean(),
  /** Claude was told to ask it, and it hasn't answered since. */
  checking: z.boolean().optional(),
  /**
   * An earlier no hasn't got to the session's state, which stayed locked:
   * nothing is sent before the session has paused.
   */
  mustPause: z.boolean().optional(),
  /** What `server_sharing` last said of the session; absent until it did. */
  answer: z
    .looseObject({
      /** Where the session stands. */
      sharing: answerFields.sharing,
      /** Which setting decided. */
      level: answerFields.level,
      /** The person hadn't been told. */
      tell: answerFields.tell,
    })
    .optional(),
});

/** One instance's plugin in the session. */
export type SharingInstance = z.infer<typeof sharingInstanceSchema>;

/**
 * The shared file, version 1. Plugins of different versions write it, so what
 * one doesn't know it leaves in place.
 */
export const sessionSharingSchema = z.looseObject({
  /**
   * The file's version, which grows only when the hooks must read it
   * differently.
   */
  v: z.literal(1),
  /** The instances, by plugin name. */
  instances: z.record(z.string().min(1), sharingInstanceSchema),
  /** The plugin whose instance gets the transcript; null: none does. */
  chosen: z.string().min(1).nullable(),
  /** A turn ended: an instance that hasn't answered isn't waited for. */
  turned: z.boolean(),
  /**
   * What Claude was last told to do or say, so that it is told once; empty
   * when something is due.
   */
  told: z.string(),
  /** A card with the question was put to the person, or they answered it. */
  asked: z.boolean(),
  /** The question was brought up again at a later message. */
  askedAgain: z.boolean(),
  /** Claude was told once more to make checks that it never made. */
  checkedAgain: z.boolean().optional(),
  /**
   * What Claude was kept from ending its turn for, once each, and at which end
   * of a turn: several plugins' hooks run at the same one.
   */
  held: z.array(
    z.looseObject({
      /** For the checks, the question, the question brought up again, or a notice. */
      step: z.enum(['check', 'question', 'again', 'notice']),
      /** The turn's `prompt_id`, and whether a hook had held it already. */
      stop: z.string(),
    }),
  ),
  /** Starting a session was held back once, for want of the parent line. */
  parentLine: z.boolean(),
  /** When the file last changed (ISO). */
  updatedAt: isoSchema,
});

/** The file the instances' plugins share about one session. */
export type SessionSharing = z.infer<typeof sessionSharingSchema>;
