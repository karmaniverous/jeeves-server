/**
 * Data fetching for file browser — drives, directories, and file content.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { DirectoryListing, DriveEntry, FileContent } from '@/lib/apiTypes';
import { createClickQueue } from '@/lib/clickQueue';
import { getFileRaw } from '@/lib/fileRaw';
import { LISTING_BATCH, listingParamsOf } from '@/lib/listingParams';
import { saveFile } from '@/lib/saveFile';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

import { useArticle } from './useArticle';
import { useLatestRef } from './useLatestRef';

/** A file's rendered view; forwards `render_diagrams` from the page URL (PDF/DOCX export via Puppeteer). */
function getFile(path: string): Promise<FileContent> {
  const renderDiagrams = new URLSearchParams(window.location.search).get(
    'render_diagrams',
  );
  return server.fileContent({
    '*': path,
    ...(renderDiagrams ? { render_diagrams: renderDiagrams } : {}),
  });
}

export function useFileData(reqPath: string, searchParams: URLSearchParams) {
  const [drives, setDrives] = useState<DriveEntry[] | null>(null);
  const [directory, setDirectory] = useState<DirectoryListing | null>(null);
  /** The path `directory` was loaded for. */
  const [directoryPath, setDirectoryPath] = useState<string | null>(null);
  const [fileRaw, setFileRaw] = useState<FileContent | null>(null);
  const { fileRendered, ticks, showArticle, addTick, redrawTicks, takeText } =
    useArticle();
  const [queue] = useState(createClickQueue);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Failure of the rendered-view request (drives the export render state). */
  const [renderError, setRenderError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const initialTab = searchParams.get('tab') === 'raw' ? 'raw' : 'rendered';
  const [viewTab, setViewTabInternal] = useState<'rendered' | 'raw'>(
    initialTab,
  );

  const file = fileRendered ?? fileRaw;

  /** The path asked for last, and its load: an older one's late answer is dropped. */
  const latestPath = useRef<string | null>(null);
  const latestLoad = useRef(0);

  const loadData = useCallback(
    async (path: string, params: URLSearchParams) => {
      latestPath.current = path;
      const load = ++latestLoad.current;
      const isShown = () => load === latestLoad.current;

      /** Read the file both ways; each is shown as it arrives. */
      const readFile = (onRawError: (e: unknown) => void) => {
        getFileRaw(path)
          .then((raw) => {
            if (!isShown()) return;
            setFileRaw(raw);
            setLoading(false);
          })
          .catch((e: unknown) => {
            if (isShown()) onRawError(e);
          });
        getFile(path)
          .then((rendered) => {
            if (isShown()) showArticle(rendered);
          })
          .catch((e: unknown) => {
            if (isShown()) setRenderError(errorMessage(e));
          });
      };

      setLoading(true);
      setError(null);
      setRenderError(null);
      setDrives(null);
      setDirectory(null);
      setFileRaw(null);
      showArticle(null);
      setEditing(false);
      setViewTabInternal(params.get('tab') === 'raw' ? 'raw' : 'rendered');

      if (!path) {
        try {
          const data = await server.drives();
          if (isShown()) setDrives(data);
        } catch (e: unknown) {
          if (isShown()) setError(errorMessage(e));
        } finally {
          if (isShown()) setLoading(false);
        }
      } else {
        try {
          // A folder answers its first batch, sorted and filtered as the
          // URL says (Decision 40); a file answers its metadata.
          const data = await server.browse({
            '*': path,
            ...listingParamsOf(params),
            limit: LISTING_BATCH,
          });
          if (!isShown()) return;
          if ('entries' in data) {
            setDirectory(data);
            setDirectoryPath(path);
            setLoading(false);
          } else {
            readFile(() => undefined);
          }
        } catch {
          if (!isShown()) return;
          readFile((e) => {
            setError(errorMessage(e));
            setLoading(false);
          });
        }
      }
    },
    [showArticle],
  );

  // Only reload data when the path changes, not when tab params change:
  // the load reads the params current at that moment through a ref.
  const searchParamsRef = useLatestRef(searchParams);
  useEffect(() => {
    const params = searchParamsRef.current;
    queueMicrotask(() => {
      void loadData(reqPath, params);
    });
  }, [loadData, reqPath, searchParamsRef]);

  /** The last {@link refetch}: an earlier one's late answer is dropped. */
  const latestRead = useRef(0);

  /** Imperatively re-fetch file data without resetting editing/view state. */
  const refetch = useCallback(async () => {
    // Another file's page has its own reads.
    if (!reqPath || latestPath.current !== reqPath) return;
    const read = ++latestRead.current;
    const isLatest = () =>
      read === latestRead.current && latestPath.current === reqPath;
    try {
      const raw = await getFileRaw(reqPath);
      if (isLatest()) setFileRaw(raw);
    } catch {
      /* ignore */
    }
    try {
      const rendered = await getFile(reqPath);
      if (isLatest()) showArticle(rendered);
    } catch {
      /* ignore */
    }
  }, [reqPath, showArticle]);

  /** Show a saved tick; a reading asked for before it doesn't have it, so it is dropped. */
  const saveTick = useCallback<typeof addTick>(
    (...tick) => {
      if (latestPath.current !== reqPath) return;
      latestRead.current += 1;
      addTick(...tick);
    },
    [reqPath, addTick],
  );

  const failTick = useCallback(() => {
    if (latestPath.current === reqPath) redrawTicks();
  }, [reqPath, redrawTicks]);

  /** Read the text the ticks left, and render the file again only when it isn't what the page shows. */
  const settleTicks = useCallback(async () => {
    if (latestPath.current !== reqPath) return;
    const read = ++latestRead.current;
    const raw = await getFileRaw(reqPath).catch(() => undefined);
    if (!raw || read !== latestRead.current || latestPath.current !== reqPath)
      return;
    if (takeText(raw)) setFileRaw(raw);
    else await refetch();
  }, [reqPath, takeText, refetch]);

  /** Save the editor's text over the version it opened, and show it. */
  const handleSave = async (content: string, version: string | undefined) => {
    try {
      const saved = await saveFile(reqPath, content, version);
      if (latestPath.current === reqPath)
        setFileRaw((raw) => {
          const shown = raw ?? fileRendered;
          return shown && { ...shown, content, sha256: saved.version };
        });
      return saved;
    } finally {
      // Not waited for; after a refusal too, so editing again opens the text
      // as it is now.
      void refetch();
    }
  };

  return {
    drives,
    directory,
    directoryPath,
    fileRaw,
    fileRendered,
    file,
    loading,
    error,
    renderError,
    editing,
    setEditing,
    viewTab,
    setViewTab: setViewTabInternal,
    handleSave,
    refetch,
    ticks: {
      saved: ticks,
      queue,
      add: saveTick,
      fail: failTick,
      settle: settleTicks,
    },
  };
}
