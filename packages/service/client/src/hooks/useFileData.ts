/**
 * Data fetching for file browser — drives, directories, and file content.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { DirectoryListing, DriveEntry, FileContent } from '@/lib/apiTypes';
import { getFileRaw } from '@/lib/fileRaw';
import { LISTING_BATCH, listingParamsOf } from '@/lib/listingParams';
import { saveFile } from '@/lib/saveFile';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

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
  const [fileRendered, setFileRendered] = useState<FileContent | null>(null);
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

  /** The path asked for last: an older load's late answer is dropped. */
  const latestPath = useRef<string | null>(null);

  const loadData = useCallback(
    async (path: string, params: URLSearchParams) => {
      latestPath.current = path;
      setLoading(true);
      setError(null);
      setRenderError(null);
      setDrives(null);
      setDirectory(null);
      setFileRaw(null);
      setFileRendered(null);
      setEditing(false);
      setViewTabInternal(params.get('tab') === 'raw' ? 'raw' : 'rendered');

      if (!path) {
        try {
          const data = await server.drives();
          setDrives(data);
        } catch (e: unknown) {
          setError(errorMessage(e));
        } finally {
          setLoading(false);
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
          if (latestPath.current !== path) return;
          if ('entries' in data) {
            setDirectory(data);
            setDirectoryPath(path);
            setLoading(false);
          } else {
            getFileRaw(path)
              .then((raw) => {
                setFileRaw(raw);
                setLoading(false);
              })
              .catch(() => undefined);
            getFile(path)
              .then(setFileRendered)
              .catch((e: unknown) => {
                setRenderError(errorMessage(e));
              });
          }
        } catch {
          getFileRaw(path)
            .then((raw) => {
              setFileRaw(raw);
              setLoading(false);
            })
            .catch((e: unknown) => {
              setError(errorMessage(e));
              setLoading(false);
            });
          getFile(path)
            .then(setFileRendered)
            .catch((e: unknown) => {
              setRenderError(errorMessage(e));
            });
        }
      }
    },
    [],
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

  /**
   * Read the file again, keeping the editing and view state. Both readings
   * are shown at once: a raw text that is newer than the article has other
   * lines than the ones the article's blocks name, and a change made on it
   * would meet the wrong lines.
   *
   * @param ticked - After a checkbox was saved: the version that left. The
   *   article shows the box already, so while the file still is that version
   *   only the raw text is read.
   */
  const refetch = useCallback(
    async (ticked?: string) => {
      // Another file's page has its own reads.
      if (!reqPath || latestPath.current !== reqPath) return;
      const read = ++latestRead.current;
      const isLatest = () =>
        read === latestRead.current && latestPath.current === reqPath;
      const raw = await getFileRaw(reqPath).catch(() => undefined);
      const rendered =
        ticked !== undefined && raw?.sha256 === ticked
          ? undefined
          : await getFile(reqPath).catch(() => undefined);
      if (!isLatest()) return;
      if (raw) setFileRaw(raw);
      if (rendered) setFileRendered(rendered);
    },
    [reqPath],
  );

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
  };
}
