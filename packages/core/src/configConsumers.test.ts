/**
 * Consumer config in the server's config (Decisions 83, 85): `consumers` is optional and stores every slice field, `$secrets` included; a slice's `key` must be a non-empty string and its consumer id no `keys` name; `consumerKeys` lists the slices that declare a key, named by consumer id.
 */

import { describe, expect, it } from 'vitest';

import { consumerKeys } from './configConsumers.js';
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

const slice = { key: 'a'.repeat(64), $secrets: ['key'], note: 'kept' };

describe('consumers', () => {
  it('is optional: a 3.16.1 config parses without it, unchanged', () => {
    const parsed = parse({});
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty('consumers');
  });

  it('keeps every slice field as written, $secrets included', () => {
    expect(
      parse({ consumers: { 'jeeves-server-openclaw': slice, other: {} } }).data
        ?.consumers,
    ).toEqual({ 'jeeves-server-openclaw': slice, other: {} });
  });

  it('refuses a key that is not a non-empty string', () => {
    for (const key of ['', '   ', 42, null, ['x']])
      expect(issues({ consumers: { plug: { key } } })).toEqual([
        [
          'consumers.plug.key',
          "consumers.plug.key must be a string that isn't blank (a key seed)",
        ],
      ]);
  });

  it('refuses a consumer id with a key that is also a keys name', () => {
    expect(
      issues({
        keys: { primary: 'seed', plug: 'other' },
        consumers: { plug: { key: 'seed2' } },
      }),
    ).toEqual([
      [
        'consumers.plug',
        "consumers.plug has a key, and keys.plug is also defined: a consumer id can't also be a key name",
      ],
    ]);
    // A slice without a key names no machine key, so it may share a name.
    expect(
      issues({
        keys: { primary: 'seed', plug: 'other' },
        consumers: { plug: { note: 'x' } },
      }),
    ).toEqual([]);
  });

  it('refuses a reserved key name as a consumer id with a key', () => {
    for (const id of ['_internal', '_plugin'])
      expect(issues({ consumers: { [id]: { key: 'seed' } } })).toEqual([
        [
          `consumers.${id}`,
          `consumers.${id} has a key, but ${id} is a reserved key name`,
        ],
      ]);
  });

  it('accepts a slice beside keys._plugin (both are accepted keys in A)', () => {
    expect(
      issues({
        keys: { primary: 'seed', _plugin: 'p' },
        consumers: { 'jeeves-server-openclaw': slice },
      }),
    ).toEqual([]);
  });
});

describe('consumerKeys', () => {
  it('lists each slice with a key, named by its consumer id', () => {
    expect(
      consumerKeys({
        a: { key: 'seed-a', $secrets: ['key'] },
        b: { other: 'x' },
        c: { key: 'seed-c' },
      }),
    ).toEqual([
      { name: 'a', seed: 'seed-a' },
      { name: 'c', seed: 'seed-c' },
    ]);
  });

  it('lists none without consumers, or for a key that is no seed', () => {
    expect(consumerKeys(undefined)).toEqual([]);
    expect(
      consumerKeys({ a: { key: '' }, b: { key: 7 }, c: { key: '  ' } }),
    ).toEqual([]);
  });
});
