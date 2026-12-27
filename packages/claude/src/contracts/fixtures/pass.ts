/**
 * Fixtures for the trade of a ticket for a pass: the request's body and the answer.
 *
 * @packageDocumentation
 */

import type { Pass, PassRequest } from '../index.js';
import { INSIDER, PASS_EXPIRES_AT } from './values.js';

const request = {
  /** From `server_sharing`'s answer; its form is the server's own. */
  ticket: 'ticket.example',
} satisfies PassRequest;

/** Bodies of `POST /api/transcript-pass`. */
export const passRequest = {
  /** Bodies the schema accepts. */
  valid: {
    /** The ticket alone: it names the person and the session. */
    request,
  },
  /** Bodies the schema refuses, each for one reason. */
  invalid: {
    /** Nothing to trade. */
    withoutTicket: {},
    /** Only the ticket says who sends. */
    personInBody: {
      ...request,
      /** A sender's attempt to name itself. */
      insider: INSIDER,
    },
  },
};

const issued = {
  /** The header's value; its form is the server's own. */
  pass: 'pass.example',
  /** Seven days after it was issued. */
  expiresAt: PASS_EXPIRES_AT,
} satisfies Pass;

/** Passes, as a trade answers one and `/event` renews one. */
export const passAnswer = {
  /** Passes the schema accepts. */
  valid: {
    /** A new pass. */
    issued,
    /** A newer server says more than this schema knows. */
    newerServer: {
      ...issued,
      /** A field of a later version. */
      later: true,
    },
  },
  /** Passes the schema refuses, each for one reason. */
  invalid: {
    /** A resumed session must know whether its pass ran out. */
    withoutEnd: {
      /** A valid value. */
      pass: issued.pass,
    },
    /** Nothing to send with. */
    emptyPass: {
      ...issued,
      /** Empty. */
      pass: '',
    },
  },
};
