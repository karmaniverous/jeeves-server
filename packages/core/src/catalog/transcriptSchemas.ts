/**
 * The schemas of `sharing`, `transcriptPass` and `transcript` (server spec 3.23, Designs 16 and 19): whether a session's transcript is kept on this instance, the person's own setting for it, and the trade of the ticket that comes with `on` for the pass the Claude plugin's hooks send with, or, where a project's main chat shuts the hooks off and where they fail, what Claude sends itself. `/event`'s answer carries the state and a renewed pass too. They mirror the Claude plugin's contracts, which the service's tests hold them to. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/**
 * A session's, project's or parent session's id. The longest still fits, in a
 * pass, in a header.
 */
const id = z.string().min(1).max(1000);

/** What to set, and on which level. */
const setSchema = z.discriminatedUnion('level', [
  z.strictObject({
    /** What the setting is for: this session, or this project. */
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

/** `sharing` body: strict, so a misspelt field is refused, never dropped. */
export const sharingBodySchema = z
  .strictObject({
    /** Left out only to set a project or the person. */
    session: id
      .optional()
      .describe(
        "The session's id, as the plugin's start note gives it. Leave it out only to set a project or the person.",
      ),
    /** Elsewhere than in a claude.ai project, a name the plugin gives. */
    project: id
      .optional()
      .describe(
        "In a claude.ai project its id (from the envelope of the session's first message); elsewhere the name the start note gives.",
      ),
    /** The session that started this one. */
    parent: id
      .optional()
      .describe(
        "The parent session's id, when this session's first message has a parent line.",
      ),
    /** Left out to ask without changing anything. */
    set: setSchema
      .optional()
      .describe(
        'What to change; leave it out to only ask. level session or project takes on or off; level person also takes ask.',
      ),
    /** Turning sharing on needs it, so that text Claude reads can't. */
    userConfirmed: z
      .boolean()
      .optional()
      .describe(
        'True once the user said yes. Needed to turn sharing on; never set it without asking them.',
      ),
    /** Nobody is there to be told, so nobody counts as told. */
    unattended: z
      .boolean()
      .optional()
      .describe(
        'True when nobody watches this session (the start note says so): then nothing has to be told, and the user is told in a later session.',
      ),
  })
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

/**
 * Where a session stands: kept or not (`on`, `off`), for the person to choose
 * (`ask`), waiting for the session that started it (`wait`), or nobody's to
 * choose, because the person may not send here or the instance files no
 * transcripts (`denied`).
 */
export const sharingStateSchema = z.enum([
  'on',
  'off',
  'ask',
  'wait',
  'denied',
]);

/** `sharing` response. */
export const sharingResponseSchema = z.object({
  /** The instance's name for people. */
  instance: z.string().min(1),
  /** The instance's address, by which its plugin knows its own answer. */
  publicUrl: z.string().min(1),
  /** Where the session, or what was set, stands now. */
  sharing: sharingStateSchema,
  /** Which setting decided; null for `ask`, `wait` and `denied`. */
  level: z.enum(['session', 'parent', 'project', 'person']).nullable(),
  /** The person hasn't been told of this yet, so tell them. */
  tell: z.boolean(),
  /**
   * With every `on` for a session: what the plugin's hooks trade, once and
   * within ten minutes, for a pass.
   */
  ticket: z.string().min(1).optional(),
});

/**
 * `transcriptSetting` body: what a person sets on the Connect page. Theirs to
 * change is their own setting; a project's or session's they can only clear,
 * since it is set in the conversation it is about.
 */
export const transcriptSettingBodySchema = z.strictObject({
  /** What to change. */
  set: z.discriminatedUnion('level', [
    z.strictObject({
      /** The person: every session with no nearer setting. */
      level: z.literal('person'),
      /** Always, never, or ask in each new session. */
      sharing: z.enum(['on', 'off', 'ask']),
    }),
    z.strictObject({
      /** Whose setting to clear. */
      level: z.enum(['session', 'project']),
      /** Its id, as `sharingSettingsSchema` lists it. */
      id,
      /** No setting: the next one that applies decides again. */
      sharing: z.null(),
    }),
  ]),
});

/** A person's own settings for keeping transcripts. */
export const sharingSettingsSchema = z.object({
  /** Their own setting; `denied` where they may not send, or nothing here files transcripts. */
  sharing: z
    .enum(['on', 'off', 'ask', 'denied'])
    .describe(
      "The person's own setting: on (always), off (never), ask (in each new session), or denied where they may not send transcripts or this instance files none.",
    ),
  /** Their projects with a setting of their own. */
  projects: z.array(
    z.object({
      /** A claude.ai project's id, or a repository or folder. */
      id: z.string(),
      /** Its setting. */
      sharing: z.enum(['on', 'off']),
    }),
  ),
  /** Their sessions with a setting of their own, the last active first. */
  sessions: z.array(
    z.object({
      /** The session's id. */
      id: z.string(),
      /** Its setting. */
      sharing: z.enum(['on', 'off']),
      /** The UTC day it was last active. */
      lastActive: z.iso.date(),
    }),
  ),
});

/** `transcriptPass` body. */
export const transcriptPassBodySchema = z.strictObject({
  /** From `sharing`'s answer: it names the person and the session. */
  ticket: z.string().min(1).describe("The ticket from sharing's answer."),
});

/** `transcriptPass` response, and what renews a pass in `/event`'s answer. */
export const transcriptPassResponseSchema = z.object({
  /** The value of `X-Jeeves-Transcript-Pass`. */
  pass: z.string().min(1),
  /** When it stops working, unless something ends it earlier (ISO). */
  expiresAt: z.iso.datetime({ precision: 3 }),
});

/**
 * One message of a `transcript` body. Claude copies it by hand, so only the
 * text is needed, and nothing else in it makes the call fail.
 */
const transcriptMessageSchema = z.looseObject({
  /** The message's id: a UUID, else one is made from what it holds. */
  id: z
    .string()
    .optional()
    .describe('The id the file gives. A message is filed once by it.'),
  /** When it was said (ISO), else now. */
  at: z.string().optional().describe('When it was said, as the file gives it.'),
  /** Who said it: `user`, `claude`, `other`, else unknown. */
  from: z
    .string()
    .optional()
    .describe('Who said it, as the file gives it: user, claude or other.'),
  /** What was said. */
  text: z.string().describe('What was said, copied from the file.'),
});

/** `transcript` body. */
export const transcriptBodySchema = z.looseObject({
  /** The file it was copied from: for the plugin's hooks, which see the call. */
  part: z.string().optional().describe("The file's part."),
  /** The session it was said in. */
  session: id.describe("The session's id, as the file gives it."),
  /** Its claude.ai project, else the name the check gave. */
  project: id
    .optional()
    .describe("The claude.ai project's id, as the file gives it."),
  /** The session's folder. */
  cwd: z.string().optional().describe("The session's folder, from the file."),
  /** What was said, in order. */
  messages: z
    .array(transcriptMessageSchema)
    .min(1)
    .describe("The file's messages, in order."),
});

/** `transcript` response. */
export const transcriptResponseSchema = z.object({
  /** False when nothing was stored, because sharing isn't on. */
  stored: z.boolean(),
  /** Where sharing stands for the session. */
  sharing: sharingStateSchema,
  /** What to do when nothing was stored. */
  message: z
    .string()
    .optional()
    .describe('Present when nothing was stored: why, and what to do.'),
});

/** A `sharing` body. */
export type SharingBody = z.infer<typeof sharingBodySchema>;

/** Where a session stands. */
export type SharingState = z.infer<typeof sharingStateSchema>;

/** A `sharing` answer. */
export type SharingResponse = z.infer<typeof sharingResponseSchema>;

/** A `transcriptSetting` body. */
export type TranscriptSettingBody = z.infer<typeof transcriptSettingBodySchema>;

/** A person's own settings for keeping transcripts. */
export type SharingSettings = z.infer<typeof sharingSettingsSchema>;

/** A `transcript` body. */
export type TranscriptBody = z.infer<typeof transcriptBodySchema>;

/** A `transcript` answer. */
export type TranscriptResponse = z.infer<typeof transcriptResponseSchema>;

/** A pass, with its end. */
export type TranscriptPass = z.infer<typeof transcriptPassResponseSchema>;
