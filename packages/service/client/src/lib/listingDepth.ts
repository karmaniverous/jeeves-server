/**
 * How far a folder listing was loaded and scrolled, per history entry (Decision 40: back restores the loaded depth and scroll position). Kept in `sessionStorage` under the router's location key, so a new visit to the same folder starts at the top while Back returns to where the user was. Storage failures (private mode, quota) are ignored.
 */

/** A listing's loaded rows and scroll offset. */
export interface ListingDepth {
  /** Rows loaded. */
  count: number;
  /** The scroll container's `scrollTop`. */
  scrollTop: number;
}

const PREFIX = 'jeeves-listing-depth:';

/**
 * Remember a listing's depth for a history entry.
 *
 * @param locationKey - The router location's key.
 * @param depth - Rows loaded and scroll offset.
 */
export function saveListingDepth(
  locationKey: string,
  depth: ListingDepth,
): void {
  try {
    sessionStorage.setItem(PREFIX + locationKey, JSON.stringify(depth));
  } catch {
    /* storage unavailable */
  }
}

/**
 * The depth remembered for a history entry.
 *
 * @param locationKey - The router location's key.
 * @returns The depth, or null when none (or unreadable) is stored.
 */
export function loadListingDepth(locationKey: string): ListingDepth | null {
  try {
    const raw = sessionStorage.getItem(PREFIX + locationKey);
    if (raw === null) return null;
    const value = JSON.parse(raw) as Partial<ListingDepth>;
    return typeof value.count === 'number' &&
      typeof value.scrollTop === 'number'
      ? { count: value.count, scrollTop: value.scrollTop }
      : null;
  } catch {
    return null;
  }
}
