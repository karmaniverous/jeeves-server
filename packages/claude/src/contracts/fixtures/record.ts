/**
 * Fixtures for `server_record`: its input, the event it enqueues and its answer.
 *
 * @packageDocumentation
 */

import type { RecordAnswer, RecordEvent, RecordInput } from '../index.js';
import {
  PLUGIN_CLIENT,
  RECEIVED_AT,
  RECORD_ID,
  SESSION_ID,
  SKILLS_CLIENT,
} from './values.js';

/** A full `server_record` input. */
export const input = {
  /** The id a retry would send again. */
  recordId: RECORD_ID,
  /** Filed from a Claude Code session, so the session's id. */
  thread: SESSION_ID,
  /** A one-line summary. */
  title: 'jeeves-server 3.20.0 review settled',
  /** One decision. */
  decided: ['Insider-route retries wait in a retry file'],
  /** One option turned down. */
  rejected: ['Inline retries in the batch'],
  /** One fact verified. */
  checked: ['The queue advances its cursor per batch'],
  /** Markdown with a heading and a blank line, so line breaks are covered. */
  body: '## Why\n\nThe batch would stall for 12 minutes.',
  /** A project named by the caller. */
  project: 'jeeves-server',
  /** A working folder, which only a session has. */
  cwd: '/home/user/jeeves-server',
  /** Only the skills plugin files records. */
  client: SKILLS_CLIENT,
} satisfies RecordInput;

/** `server_record` inputs. */
export const recordInput = {
  /** Inputs the schema accepts. */
  valid: {
    /** Every field set. */
    input,
    /** Only the required fields, as from a chat with no project or folder. */
    minimal: {
      /** Required even here: it is what makes a retry safe. */
      recordId: RECORD_ID,
      /** An id minted for a chat, not a UUID. */
      thread: 'chat-5d3f',
      /** A title is always needed. */
      title: 'A settled question',
      /** Empty, not left out. */
      decided: [],
      /** Empty, not left out. */
      rejected: [],
      /** Empty, not left out. */
      checked: [],
      /** Required, as in every record. */
      client: SKILLS_CLIENT,
    } satisfies RecordInput,
  },
  /** Inputs the schema refuses, each for one reason. */
  invalid: {
    /** The id must be a UUID. */
    notUuid: {
      ...input,
      /** A readable id, which could clash with another. */
      recordId: 'record-1',
    },
    /** The title is over its limit. */
    longTitle: {
      ...input,
      /** One character over the 200 allowed. */
      title: 'x'.repeat(201),
    },
    /** The body is over its limit. */
    largeBody: {
      ...input,
      /** One byte over the 64 KiB allowed. */
      body: 'x'.repeat(64 * 1024 + 1),
    },
    /** An instance's plugin can't file records. */
    wrongClient: {
      ...input,
      /** A valid client claim, but of the wrong plugin. */
      client: PLUGIN_CLIENT,
    },
  },
};

/** The event that input becomes. */
export const recordEvent = {
  /** What a drain route matches on. */
  type: 'jeeves.claude.record',
  /** The current version. */
  v: 1,
  ...input,
  /** Added by the server, never sent by the caller. */
  receivedAt: RECEIVED_AT,
} satisfies RecordEvent;

/** Record events, as `server_record` enqueues them. */
export const recordEventFile = {
  /** Events the schema accepts. */
  valid: {
    /** The full input with the server's fields. */
    recordEvent,
  },
  /** Events the schema refuses, each for one reason. */
  invalid: {
    /** A later version, which this schema can't read. */
    unknownVersion: {
      ...recordEvent,
      /** The next version. */
      v: 2,
    },
    /** The time lacks its milliseconds. */
    secondsOnly: {
      ...recordEvent,
      /** Valid ISO 8601, but less precise than the contract. */
      receivedAt: '2026-12-14T05:30:00Z',
    },
  },
};

/** What every answer to `server_record` says, filed or not. */
const receipt = {
  /** The id the caller sent. */
  recordId: RECORD_ID,
  /** When the server first saw that id. */
  receivedAt: RECEIVED_AT,
};

/** `server_record`'s answers. */
export const recordAnswer = {
  /** Answers the schema accepts. */
  valid: {
    /** A route took the record. */
    filed: {
      /** The record route. */
      matched: 'claude-record',
      ...receipt,
    } satisfies RecordAnswer,
    /** The instance has no record route, so nothing was filed. */
    unmatched: {
      /** No route took it. */
      matched: null,
      ...receipt,
    } satisfies RecordAnswer,
  },
  /** Answers the schema refuses. */
  invalid: {
    /** A record can only be taken by the record route. */
    otherRoute: {
      /** A real answer from `/event`, but for a webhook. */
      matched: 'jira',
      ...receipt,
    },
  },
};
