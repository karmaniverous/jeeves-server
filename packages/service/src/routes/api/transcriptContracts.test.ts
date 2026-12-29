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
  )(
    '%s is taken',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'The server refuses what the plugin sends, so conversations are not saved after an update.',
      },
    },
    (_name, schema, value) => {
      expect(schema.safeParse(value).success).toBe(true);
    },
  );
});
