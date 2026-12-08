/**
 * Generic in-memory TTL state map.
 *
 * Stores entries keyed by string with automatic expiry, optionally capped:
 * storing a new key into a full map drops the oldest entry (storing a key
 * again makes it the newest). Used by the OAuth client feature's state and
 * by the authorization server's pending requests and codes.
 *
 * @packageDocumentation
 */

/** A TTL-managed state map instance. */
export interface TtlStateMap<T> {
  /** Store an entry with automatic TTL expiry. */
  store(key: string, data: T): void;
  /** Consume an entry (single-use). Returns null if not found or expired. */
  consume(key: string): T | null;
  /** Read an entry without consuming it. Returns null if not found or expired. */
  peek(key: string): T | null;
  /** How many entries it holds. */
  readonly size: number;
  /** Clear all entries. */
  clearAll(): void;
}

/**
 * Create a new TTL state map.
 *
 * @param ttlMs - Time-to-live in milliseconds.
 * @param maxEntries - The most entries it holds (default: no limit).
 * @returns A TtlStateMap instance.
 */
export function createTtlStateMap<T>(
  ttlMs: number,
  maxEntries = Infinity,
): TtlStateMap<T> {
  // Insertion order is age order: a key stored again is deleted first, so
  // the first key is always the oldest.
  const dataMap = new Map<string, T>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const drop = (key: string): void => {
    dataMap.delete(key);
    clearTimeout(timers.get(key));
    timers.delete(key);
  };

  return {
    store(key: string, data: T): void {
      drop(key);
      if (dataMap.size >= maxEntries) drop(dataMap.keys().next().value!);

      dataMap.set(key, data);
      timers.set(
        key,
        setTimeout(() => {
          dataMap.delete(key);
          timers.delete(key);
        }, ttlMs),
      );
    },

    consume(key: string): T | null {
      const data = dataMap.get(key);
      if (data === undefined) return null;
      drop(key);
      return data;
    },

    peek(key: string): T | null {
      return dataMap.get(key) ?? null;
    },

    get size() {
      return dataMap.size;
    },

    clearAll(): void {
      for (const timer of timers.values()) clearTimeout(timer);
      dataMap.clear();
      timers.clear();
    },
  };
}
