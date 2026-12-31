/**
 * A folder's listing view (Decision 40): one toolbar row (the filters and the count on the left, New file and New folder on the right for an insider who may write there), the sortable table with its pinned header, and infinite scroll (the next batch loads as the user nears the bottom, with a Load more button as the fallback). Sort and filters live in the URL, so they survive a reload and Back restores them; insider and shared folder views alike. Insiders also get a menu per row (Decision 39); the listing reloads after each change.
 */
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

import { DirectoryFilters } from '@/components/DirectoryFilters';
import { DirectoryTable } from '@/components/DirectoryTable';
import { NewEntryButtons } from '@/components/NewEntryButtons';
import { Button } from '@/components/ui/button';
import { useDirectoryListing } from '@/hooks/useDirectoryListing';
import { allowsLevel } from '@/lib/accessLevel';
import type { DirectoryListing } from '@/lib/apiTypes';
import {
  type ListingParams,
  listingParamsOf,
  type ListingSort,
  sortedBy,
  withListingParams,
} from '@/lib/listingParams';
import type { ShareSettings } from '@/lib/shareLinks';

/** How close to the bottom (px) the next batch starts loading. */
const PREFETCH_MARGIN_PX = 400;

interface DirectoryListingViewProps {
  reqPath: string;
  /** The first batch, as the page loaded it. */
  initial: DirectoryListing;
  /** The path `initial` was loaded for (the page may still hold the last folder's). */
  initialPath: string | null;
  isInsider: boolean;
  shareSettings: ShareSettings;
  onShareSettingsChange: (settings: ShareSettings) => void;
  /** The scroll container the listing sits in. */
  scrollRef: RefObject<HTMLElement | null>;
}

/**
 * The listing of `reqPath`, once the page holds that folder's first batch:
 * nothing while it still holds the previous folder's (one render after a
 * navigation), so the view mounts afresh per folder and no folder's rows,
 * depth or scroll carry over to another's history entry.
 */
export function DirectoryListingView(props: DirectoryListingViewProps) {
  if (props.initialPath !== props.reqPath) return null;
  return <FolderListing {...props} />;
}

/** One folder's listing view. */
function FolderListing({
  reqPath,
  initial,
  isInsider,
  shareSettings,
  onShareSettingsChange,
  scrollRef,
}: DirectoryListingViewProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const params = listingParamsOf(searchParams);
  const { entries, total, extensions, hasMore, busy, error, loadMore, retry } =
    useDirectoryListing({
      reqPath,
      initial,
      params,
      scrollRef,
      // The first history entry's key is always "default": the path tells
      // that entry's folders apart.
      locationKey: `${location.key}:${reqPath}`,
    });

  const setParams = useCallback(
    (next: ListingParams) => {
      setSearchParams((prev) => withListingParams(prev, next), {
        replace: true,
      });
    },
    [setSearchParams],
  );
  const onSort = (column: ListingSort) => {
    setParams(sortedBy(params, column));
  };
  const onFilters = useCallback(
    (filters: { name: string; type: string }) => {
      setParams({ ...listingParamsOf(searchParams), ...filters });
    },
    [searchParams, setParams],
  );

  // Infinite scroll: load the next batch when the end comes near.
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || busy || error) return;
    const observer = new IntersectionObserver(
      (records) => {
        if (records.some((r) => r.isIntersecting)) void loadMore();
      },
      {
        root: scrollRef.current,
        rootMargin: `0px 0px ${String(PREFETCH_MARGIN_PX)}px 0px`,
      },
    );
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [busy, error, hasMore, loadMore, scrollRef]);

  return (
    <div>
      <div className="flex items-start justify-between gap-2 mb-3">
        <DirectoryFilters
          name={params.name ?? ''}
          type={params.type ?? ''}
          extensions={extensions}
          onChange={onFilters}
        >
          <p
            role="status"
            className="text-muted-foreground text-sm whitespace-nowrap"
          >
            {error && entries.length === 0
              ? 'The list could not be loaded'
              : hasMore
                ? `Showing ${String(entries.length)} of ${String(total)} items`
                : `${String(total)} items`}
          </p>
        </DirectoryFilters>
        {isInsider && allowsLevel(initial.level, 'write') && (
          <NewEntryButtons folder={reqPath} onCreated={() => void retry()} />
        )}
      </div>
      <DirectoryTable
        entries={entries}
        basePath={reqPath}
        isInsider={isInsider}
        shareSettings={shareSettings}
        onShareSettingsChange={onShareSettingsChange}
        sort={params.sort ?? 'name'}
        order={params.order ?? 'asc'}
        onSort={onSort}
        onChanged={isInsider ? () => void retry() : undefined}
      />
      <div ref={sentinelRef} aria-hidden className="h-px" />
      {error && (
        <div role="alert" className="text-destructive text-sm mt-3">
          Error: {error}
        </div>
      )}
      {error && !hasMore && (
        <div className="flex justify-center mt-3">
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              void retry();
            }}
          >
            Retry
          </Button>
        </div>
      )}
      {hasMore && (
        <div className="flex justify-center mt-3">
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              void loadMore();
            }}
          >
            {busy ? 'Loading…' : 'Load more'}
          </Button>
        </div>
      )}
    </div>
  );
}
