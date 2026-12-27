/**
 * The parts of a Claude Code log row that `conversationOf` reads, as Zod schemas. Claude Code's log format is internal, so every schema is loose: it names only what decides, and leaves the rest alone. A field that may be missing may also be null. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/** One content block of a message. */
const blockSchema = z.looseObject({
  type: z.string(),
  text: z.string().nullish(),
  name: z.string().nullish(),
  content: z.unknown().optional(),
});

/** What a message holds: plain text, or blocks. */
const contentSchema = z.union([z.string(), z.array(blockSchema)]);

/** Who a row comes from, where Claude Code says so. */
const originSchema = z.looseObject({ kind: z.string() });

/** A row that a person, Claude or Claude Code added to the conversation. */
export const messageRowSchema = z.looseObject({
  type: z.enum(['user', 'assistant']),
  message: z.looseObject({
    model: z.string().nullish(),
    content: contentSchema,
  }),
  origin: originSchema.nullish(),
  isMeta: z.boolean().nullish(),
  isSidechain: z.boolean().nullish(),
  isCompactSummary: z.boolean().nullish(),
  isApiErrorMessage: z.boolean().nullish(),
  toolUseResult: z.unknown().optional(),
});

/** A message that was sent while Claude was at work. */
export const queuedRowSchema = z.looseObject({
  type: z.literal('attachment'),
  attachment: z.looseObject({
    type: z.literal('queued_command'),
    prompt: contentSchema,
    commandMode: z.string().nullish(),
    origin: originSchema.nullish(),
    isMeta: z.boolean().nullish(),
  }),
});

/** A tool result with a person's words: their answers, or an edited plan. */
export const answeredSchema = z.union([
  z.looseObject({ answers: z.record(z.string(), z.unknown()) }),
  z.looseObject({ planWasEdited: z.literal(true) }),
]);

/** One content block. */
export type Block = z.infer<typeof blockSchema>;

/** What a message holds. */
export type Content = z.infer<typeof contentSchema>;

/** A row of the conversation, as read. */
export type MessageRow = z.infer<typeof messageRowSchema>;
