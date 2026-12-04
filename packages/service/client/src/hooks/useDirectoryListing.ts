/**
 * A folder listing loaded in server-side batches (Decision 40): starts from the first batch the page loaded, appends the next batch on `loadMore` (by cursor), restarts from the top when the sort or a filter changes (a failed restart clears the rows, so no old cursor is sent with the new view; `retry` runs it again), and on Back loads to the remembered depth and restores the scroll position. Remembers depth and scroll per history entry, at most once a frame while the user scrolls.
 */
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { BROWSE_LIMIT_MAX } from '@karmaniverous/jeeves-server-sdk';

import type { DirectoryEntry, DirectoryListing } from '@/lib/apiTypes';
import { loadListingDepth, saveListingDepth } from '@/lib/listingDepth';
import {
  LISTING_BATCH,
  listingKey,
  type ListingParams,
} from '@/lib/listingParams';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

/** Fetch one batch of a folder listing. */
async function fetchListingBatch(
  path: string,
  params: ListingParams,
  limit: number,
  cursor?: string,
): Promise<DirectoryListing> {
  const data = await server.browse({
    '*': path,
    ...params,
    limit: Math.min(limit, BROWSE_LIMIT_MAX),
    ...(cursor ? { cursor } : {}),
  });
  if (!('entries' in data)) throw new Error('Not a folder');
  return data;
}

/** What {@link useDirectoryListing} needs. */
export interface DirectoryListingOptions {
  /** The folder's browse path. */
  reqPath: string;
  /** The first batch, as the page loaded it. */
  initial: DirectoryListing;
  /** The current sort and filters. */
  params: ListingParams;
  /** The scroll container. */
  scrollRef: RefObject<HTMLElement | null>;
  /** The router location's key (one per history entry). */
  locationKey: string;
}

/** A listing loaded so far. */
interface Loaded {
  entries: DirectoryEntry[];
  nextCursor?: string;
  total: number;
  extensions: string[];
}

const loadedOf = (data: DirectoryListing): Loaded => ({
  entries: data.entries,
  nextCursor: data.nextCursor,
  total: data.total ?? data.entries.length,
  extensions: data.extensions ?? [],
});

/**
 * Load a folder listing batch by batch.
 *
 * @returns The rows loaded, the matching total, the folder's extensions,
 *   whether more remain, `loadMore` and `retry` (restart the view).
 */
export function useDirectoryListing({
  reqPath,
  initial,
  params,
  scrollRef,
  locationKey,
}: DirectoryListingOptions) {
  const [loaded, setLoaded] = useState<Loaded>(() => loadedOf(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = listingKey(params);
  const keyRef = useRef(key);
  /** The latest request's number; only its result is applied. */
  const seqRef = useRef(0);
  const pendingRef = useRef(false);
  /** Back: the depth to load to and the scroll to restore, until done. */
  const restoreRef = useRef(loadListingDepth(locationKey));

  /**
   * Run a fetch: `loadMore` waits its turn (none while one is pending), a
   * restart supersedes whatever is pending.
   */
  const run = useCallback(
    async (
      fetch: () => Promise<DirectoryListing>,
      append: boolean,
    ): Promise<boolean> => {
      if (append && pendingRef.current) return false;
      const seq = ++seqRef.current;
      pendingRef.current = true;
      setBusy(true);
      try {
        const data = await fetch();
        if (seq !== seqRef.current) return false;
        setError(null);
        setLoaded((prev) =>
          append
            ? { ...loadedOf(data), entries: [...prev.entries, ...data.entries] }
            : loadedOf(data),
        );
        return true;
      } catch (e: unknown) {
        if (seq !== seqRef.current) return false;
        setError(errorMessage(e));
        // A failed restart leaves no rows of the old view (nor its cursor).
        if (!append)
          setLoaded((prev) => ({
            ...prev,
            entries: [],
            nextCursor: undefined,
            total: 0,
          }));
        return false;
      } finally {
        if (seq === seqRef.current) {
          pendingRef.current = false;
          setBusy(false);
        }
      }
    },
    [],
  );

  const loadMore = useCallback(
    (limit = LISTING_BATCH) => {
      const cursor = loaded.nextCursor;
      if (!cursor) return Promise.resolve(false);
      return run(() => fetchListingBatch(reqPath, params, limit, cursor), true);
    },
    [loaded.nextCursor, params, reqPath, run],
  );

  /** Load the current view's first batch, replacing the rows. */
  const retry = useCallback(
    () => run(() => fetchListingBatch(reqPath, params, LISTING_BATCH), false),
    [params, reqPath, run],
  );

  // A new sort or filter restarts from the top.
  useEffect(() => {
    if (keyRef.current === key) return;
    keyRef.current = key;
    restoreRef.current = null;
    void retry();
    scrollRef.current?.scrollTo({ top: 0 });
  }, [key, retry, scrollRef]);

  // A folder's view opens at the top, before paint: the scroll container
  // still holds the last page's offset, which on a shorter list would sit at
  // the bottom and load the next batch at once. Back restores its own below.
  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [scrollRef]);

  // Back: load to the remembered depth, then restore the scroll position.
  useEffect(() => {
    const target = restoreRef.current;
    if (!target) return;
    if (
      error === null &&
      loaded.entries.length < target.count &&
      loaded.nextCursor
    ) {
      void loadMore(target.count - loaded.entries.length);
      return;
    }
    restoreRef.current = null;
    scrollRef.current?.scrollTo({ top: target.scrollTop });
  }, [error, loadMore, loaded, scrollRef]);

  // Remember depth and scroll for this history entry: the offset is read
  // on every scroll event, written at most once a frame (and once more if a
  // write is still pending when the view goes).
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let scrollTop = scroller.scrollTop;
    let frame = 0;
    const save = () => {
      frame = 0;
      if (restoreRef.current) return;
      saveListingDepth(locationKey, {
        count: loaded.entries.length,
        scrollTop,
      });
    };
    const onScroll = () => {
      scrollTop = scroller.scrollTop;
      if (frame === 0) frame = requestAnimationFrame(save);
    };
    save();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (frame !== 0) {
        cancelAnimationFrame(frame);
        save();
      }
    };
  }, [loaded.entries.length, locationKey, scrollRef]);

  return {
    entries: loaded.entries,
    total: loaded.total,
    extensions: loaded.extensions,
    hasMore: loaded.nextCursor !== undefined,
    busy,
    error,
    loadMore,
    retry,
  };
}
