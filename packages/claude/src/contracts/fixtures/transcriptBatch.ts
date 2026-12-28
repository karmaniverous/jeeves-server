/**
 * Fixtures for what Claude sends of a claude.ai project's main chat: a few messages at a time.
 *
 * @packageDocumentation
 */

import type { TranscriptBatch } from '../index.js';
import { PROJECT, SESSION_ID } from './values.js';

const said = {
  /** Of the log row. */
  id: '0b9d9d5e-6f0f-8a4c-8b1e-2f6d1c7a9e10',
  /** When it was said. */
  at: '2026-12-14T05:30:00.000Z',
  /** A person. */
  from: 'user',
  /** What they said. */
  text: 'Hello. What is 2 + 2?',
} satisfies TranscriptBatch['messages'][number];

const main = {
  /** The file's name. */
  part: '0-1.json',
  /** Claude Code's id for the session. */
  session: SESSION_ID,
  /** As `server_sharing` gets it. */
  project: PROJECT,
  /** The session's folder. */
  cwd: '/home/claude',
  /** A question and its answer. */
  messages: [
    said,
    {
      /** Of the next row. */
      id: '7c2b6a10-91d3-8e55-9f02-4a8be1d0c321',
      /** Two seconds later. */
      at: '2026-12-14T05:30:02.000Z',
      /** Claude. */
      from: 'claude',
      /** What it answered. */
      text: '2 + 2 is 4.',
    },
  ],
} satisfies TranscriptBatch;

/** What such calls hold. */
export const transcriptBatch = {
  /** Batches the plugin writes. */
  valid: {
    /** A project's main chat. */
    main,
  },
  /** Batches it doesn't, each for one reason. */
  invalid: {
    /** Nothing to file. */
    withoutMessages: {
      ...main,
      /** None. */
      messages: [],
    },
    /** Only the connector says who sends. */
    personInBatch: {
      ...main,
      /** A sender's attempt to name itself. */
      insider: 'someone@example.com',
    },
    /** Nothing was said. */
    emptyText: {
      ...main,
      /** One empty message. */
      messages: [
        {
          ...said,
          /** Empty. */
          text: '',
        },
      ],
    },
  },
};
