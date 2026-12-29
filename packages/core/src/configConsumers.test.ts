import { describe, expect, it } from 'vitest';

import { jeevesConfigSchema } from './schema.js';

const base = {
  chromePath: 'chrome',
  auth: { modes: ['keys'] },
  keys: { primary: 'seed' },
};

/** Parse `base` with `extra` merged in. */
const parse = (extra: Record<string, unknown>) =>
  jeevesConfigSchema.safeParse({ ...base, ...extra });

/** The issues of `base` with `extra`, as path and message. */
const issues = (extra: Record<string, unknown>) =>
  (parse(extra).error?.issues ?? []).map((i) => [i.path.join('.'), i.message]);

describe('consumers', () => {
  it(
    'refuses a reserved key name as a consumer id with a key',
    {
      meta: {
        harm: 'access',
        catches:
          'A consumer in the config takes the place of a built-in key and gets its rights.',
      },
    },
    () => {
      for (const id of ['_internal', '_plugin'])
        expect(issues({ consumers: { [id]: { key: 'seed' } } })).toEqual([
          [
            `consumers.${id}`,
            `consumers.${id} has a key, but ${id} is a reserved key name`,
          ],
        ]);
    },
  );
});
