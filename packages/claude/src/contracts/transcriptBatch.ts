/**
 * What the plugin sends of a claude.ai project's main chat through the connector (server spec 3.23, Design 18): the text of a file it wrote, given to `server_transcript` as `batch` by a hook on Claude's reading of it.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { transcriptChunkSchema } from './transcriptChunk.js';

/** The text of such a file, parsed. */
export const transcriptBatchSchema = z.strictObject({
  /**
   * The file's version, which grows only when the server must read it
   * differently.
   */
  v: z.literal(1),
  /** The claude.ai project's id, as `server_sharing` gets it. */
  project: z.string().min(1).optional(),
  /** What `/event` would get. */
  chunk: transcriptChunkSchema,
});

/** The text of such a file, parsed. */
export type TranscriptBatch = z.infer<typeof transcriptBatchSchema>;
