/**
 * Fixtures for the text of a file that goes through the connector: a project's main chat, one chunk at a time.
 *
 * @packageDocumentation
 */

import type { TranscriptBatch } from '../index.js';
import { transcriptChunk } from './session.js';
import { PROJECT } from './values.js';

/** A chunk as a pass would carry it. */
const chunk = transcriptChunk.valid.withPass;

const main = {
  /** The version. */
  v: 1,
  /** As `server_sharing` gets it. */
  project: PROJECT,
  /** What `/event` would get. */
  chunk,
} satisfies TranscriptBatch;

/** What such files hold. */
export const transcriptBatch = {
  /** Batches the schema accepts. */
  valid: {
    /** A project's main chat. */
    main,
    /** Of no project. */
    withoutProject: {
      /** The version. */
      v: main.v,
      /** The chunk. */
      chunk,
    },
  },
  /** Batches the schema refuses, each for one reason. */
  invalid: {
    /** Nothing to file. */
    withoutChunk: {
      /** The version. */
      v: main.v,
      /** The project. */
      project: main.project,
    },
    /** Only the connector says who sends. */
    personInBatch: {
      ...main,
      /** A sender's attempt to name itself. */
      insider: 'someone@example.com',
    },
    /** Another event's body. */
    otherType: {
      ...main,
      /** Not a transcript chunk. */
      chunk: {
        ...chunk,
        /** The type of a record. */
        type: 'jeeves.claude.record',
      },
    },
  },
};
