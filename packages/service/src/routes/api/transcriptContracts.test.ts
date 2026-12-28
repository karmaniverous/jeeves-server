/**
 * The bodies and answers of `sharing`, `transcriptPass`, `transcript` and `/event` against the Claude plugin's contracts (server spec 3.23, Designs 16 and 18): core can't import the optional package, so its schemas are held to the plugin's fixtures here. What the plugin sends is taken, what it refuses to send is refused, and each answer the plugin reads is one the server may give.
 */

import {
  eventAnswer,
  passAnswer,
  passRequest,
  sharingAnswer,
  sharingInput,
} from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

const sharing = SERVER_CATALOG.byName('sharing');
const transcriptPass = SERVER_CATALOG.byName('transcriptPass');
const receiveEvent = SERVER_CATALOG.byName('receiveEvent');

/** A schema, as far as these tests use it. */
interface Schema {
  safeParse: (value: unknown) => { success: boolean; data?: unknown };
}

/** Named values with the schema each is for. */
const cases = (
  sets: [string, Schema, Record<string, unknown>][],
): [string, Schema, unknown][] =>
  sets.flatMap(([entry, schema, values]) =>
    Object.entries(values).map(([name, value]): [string, Schema, unknown] => [
      `${entry} ${name}`,
      schema,
      value,
    ]),
  );

describe('transcript contracts', () => {
  it.each(
    cases([
      ['sharing', sharing.body, sharingInput.valid],
      ['transcriptPass', transcriptPass.body, passRequest.valid],
      ['sharing answer', sharing.response, sharingAnswer.valid],
      ['pass answer', transcriptPass.response, passAnswer.valid],
      ['event answer', receiveEvent.response, eventAnswer.valid],
    ]),
  )('%s is taken', (_name, schema, value) => {
    expect(schema.safeParse(value).success).toBe(true);
  });

  it.each(
    cases([
      ['sharing', sharing.body, sharingInput.invalid],
      ['transcriptPass', transcriptPass.body, passRequest.invalid],
    ]),
  )('%s is refused', (_name, schema, value) => {
    expect(schema.safeParse(value).success).toBe(false);
  });
});
