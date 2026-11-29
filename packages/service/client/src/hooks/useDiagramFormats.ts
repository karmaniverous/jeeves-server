/**
 * The export formats the server's link-info lists for a diagram file, so the
 * Download menu offers only formats this host can produce (#283).
 */
import { useEffect, useState } from 'react';

import { diagramEntryOf } from '@/lib/downloadItems';
import { client } from '@/lib/server';

/** No formats: other files, before link-info answers, or when it fails. */
const NONE: readonly string[] = [];

/**
 * Link-info's export formats for the diagram at `reqPath`.
 *
 * @param reqPath - Browse path of the file.
 * @param fileType - The file's type, or undefined for a directory.
 * @returns The formats; none for a file that isn't a diagram, until
 *   link-info answers, or when it fails.
 */
export function useDiagramFormats(
  reqPath: string,
  fileType: string | undefined,
): readonly string[] {
  const isDiagram = fileType !== undefined && diagramEntryOf(fileType) !== null;
  // Formats are kept with the path they belong to, so a previous file's
  // never show for the next one.
  const [loaded, setLoaded] = useState<{
    path: string;
    formats: readonly string[];
  } | null>(null);

  useEffect(() => {
    if (!isDiagram) return;
    let live = true;
    const settle = (formats: readonly string[]) => {
      if (live) setLoaded({ path: reqPath, formats });
    };
    client.linkInfo({ '*': reqPath }).then(
      (info) => {
        settle(
          info.exists
            ? (info.exportLinks ?? []).map((link) => link.format)
            : NONE,
        );
      },
      () => {
        settle(NONE);
      },
    );
    return () => {
      live = false;
    };
  }, [reqPath, isDiagram]);

  return isDiagram && loaded?.path === reqPath ? loaded.formats : NONE;
}
