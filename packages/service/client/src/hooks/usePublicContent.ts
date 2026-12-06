/**
 * One of the server's public pages (`publicContent`: readme, privacy, terms, mcp-for-users), loaded again whenever the slug changes.
 */
import { useEffect, useState } from 'react';

import type { FileContent } from '@/lib/apiTypes';
import { client } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

/** A public page's load state. */
export interface PublicContentState {
  /** The page, once loaded. */
  file: FileContent | null;
  /** The load is running. */
  loading: boolean;
  /** Why loading failed, if it did. */
  error: string | null;
}

/** The state while a page loads. */
const LOADING: PublicContentState = { file: null, loading: true, error: null };

/**
 * Load a public page.
 *
 * @param slug - The page's slug.
 * @returns The load state.
 */
export function usePublicContent(slug: string): PublicContentState {
  const [state, setState] = useState<PublicContentState>(LOADING);
  // A new slug shows loading at once, never the previous page under it
  // (set during render, as React advises for state derived from props).
  const [loadedSlug, setLoadedSlug] = useState(slug);
  if (loadedSlug !== slug) {
    setLoadedSlug(slug);
    setState(LOADING);
  }

  useEffect(() => {
    let cancelled = false;
    client
      .publicContent({ slug })
      .then((file) => {
        if (!cancelled) setState({ file, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setState({
            file: null,
            loading: false,
            error: errorMessage(err, 'Failed to load content'),
          });
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  return state;
}
