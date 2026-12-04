/**
 * Consumer config (Decisions 83, 85; #339): the `consumers` area jeeves' installer writes into the server's config, one slice per consumer plugin, and the one slice kind the server acts on: a string `key` is a key seed, accepted as an unscoped machine key named by the consumer id. Every other slice field is stored as written. Pure.
 *
 * @packageDocumentation
 */

import { type ConsumerConfigs, consumersSchema } from '@karmaniverous/jeeves';

export { type ConsumerConfigs, consumersSchema };

/** A machine key from a consumer slice: the consumer id and its seed. */
export interface ConsumerKey {
  /** The consumer id, the key's name. */
  name: string;
  /** The slice's `key`: the key seed. */
  seed: string;
}

/**
 * True for a usable key seed: a string with something besides spaces. The
 * one rule for a consumer slice's `key` (here and in the config check) and
 * the CLI's `-c` read (T30, #351 finding 18).
 *
 * @param value - A config value.
 * @returns Whether it is a key seed.
 */
export const isKeySeed = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

/**
 * The machine keys the consumer slices declare: each slice whose `key` is
 * a string with something besides spaces, named by its consumer id.
 *
 * @param consumers - The config's `consumers` (absent: none).
 * @returns One entry per such slice, in the slices' order.
 */
export function consumerKeys(
  consumers: ConsumerConfigs | undefined,
): ConsumerKey[] {
  return Object.entries(consumers ?? {}).flatMap(([name, slice]) =>
    isKeySeed(slice.key) ? [{ name, seed: slice.key }] : [],
  );
}
