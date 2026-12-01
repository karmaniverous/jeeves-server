/**
 * Test harness for the folder listing view (Decision 40): a fake `browse` over a folder of 250 files (name filter, name order, numeric cursors), a probe recording the router's location and `navigate`, and a `Folder` route that loads the first batch when the path changes, as `useFileData` does, then shows the view. Test-only.
 */
import { createElement, useEffect, useState } from 'react';
import {
  type NavigateFunction,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';

import { DirectoryListingView } from '@/components/DirectoryListingView';
import { useLatestRef } from '@/hooks/useLatestRef';
import type { DirectoryListing } from '@/lib/apiTypes';
import { LISTING_BATCH, listingParamsOf } from '@/lib/listingParams';

/** The fake folder: f000.md … f249.md. */
const NAMES = Array.from(
  { length: 250 },
  (_, i) => `f${String(i).padStart(3, '0')}.md`,
);

/** The fake `browse`'s input. */
export interface FakeBrowseInput {
  '*': string;
  order?: string;
  name?: string;
  limit?: number;
  cursor?: string;
}

/** The fake `browse`: name filter, name order, numeric cursors. */
export function fakeBrowse(input: FakeBrowseInput): Promise<DirectoryListing> {
  let rows = NAMES.filter((n) => n.includes(input.name ?? ''));
  if (input.order === 'desc') rows = [...rows].reverse();
  const start = input.cursor ? Number(input.cursor) : 0;
  const end = start + (input.limit ?? rows.length);
  return Promise.resolve({
    path: input['*'],
    entries: rows.slice(start, end).map((name) => ({
      name,
      type: 'file' as const,
      ext: '.md',
      size: 1,
      mtime: '2026-01-01',
      itemCount: null,
    })),
    breadcrumbs: [],
    isInsider: false,
    ...(end < rows.length ? { nextCursor: String(end) } : {}),
    total: rows.length,
    extensions: ['.md'],
  });
}

/** What the probe saw last. */
export const seen: {
  navigate?: NavigateFunction;
  search: string;
  key: string;
} = { search: '', key: '' };

/** Records the router's navigate function, the page query and the key. */
export function Probe() {
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    Object.assign(seen, {
      navigate,
      search: location.search,
      key: location.key,
    });
  }, [location, navigate]);
  return null;
}

/**
 * The file browser's folder page as far as the view sees it: loads a
 * folder's first batch when the path changes, with the query the URL has
 * then, and keeps showing the previous folder's batch until the new one
 * arrives, as `useFileData` and `FileBrowser` do.
 */
export function Folder({
  scroller,
  isInsider = false,
}: {
  scroller: HTMLElement;
  isInsider?: boolean;
}) {
  const path = useParams()['*'] ?? '';
  const [search] = useSearchParams();
  const searchRef = useLatestRef(search);
  const [loaded, setLoaded] = useState<{
    path: string;
    initial: DirectoryListing;
  } | null>(null);
  useEffect(() => {
    void fakeBrowse({
      '*': path,
      ...listingParamsOf(searchRef.current),
      limit: LISTING_BATCH,
    }).then((initial) => {
      setLoaded({ path, initial });
    });
  }, [path, searchRef]);
  if (!loaded) return null;
  return createElement(DirectoryListingView, {
    reqPath: path,
    initial: loaded.initial,
    initialPath: loaded.path,
    isInsider,
    shareSettings: { expiry: '', depth: 0, dirs: false },
    onShareSettingsChange: () => undefined,
    scrollRef: { current: scroller },
  });
}
