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
    typeof slice.key === 'string' && slice.key.trim() !== ''
      ? [{ name, seed: slice.key }]
      : [],
  );
}
