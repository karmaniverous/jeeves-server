/**
 * The rendered reading of a file and what the person ticked in it since: the text it holds is always the one its lines are of, and a ticked box needs no new rendering.
 */
import { useCallback, useRef, useState } from 'react';

import type { FileContent } from '@/lib/apiTypes';

/** Boxes ticked or unticked since the reading, by index. */
export type Ticks = Readonly<Record<number, boolean>>;

/** The versions a saved change went between, as `fileMutate` answers them. */
export interface SavedVersions {
  previousSha256?: string;
  sha256?: string;
}

interface Article {
  /** The reading, with the text its lines are of. */
  file: FileContent;
  ticks: Ticks;
  /** The version the page shows: the reading with the ticks. */
  version: string | undefined;
}

/**
 * Hold the rendered reading.
 *
 * @returns It, its ticks, and how to change them.
 */
export function useArticle() {
  const [article, setArticle] = useState<Article | null>(null);
  // Read by answers that arrive before React has rendered the last one.
  const latest = useRef<Article | null>(null);

  const put = useCallback((next: Article | null) => {
    latest.current = next;
    setArticle(next);
  }, []);

  /** Show a new reading; it has every saved tick. */
  const showArticle = useCallback(
    (file: FileContent | null) => {
      put(file && { file, ticks: {}, version: file.sha256 });
    },
    [put],
  );

  /**
   * Add a saved tick. When somebody else's change came before it, what the
   * page shows is no version of the file any more, until it is read again.
   */
  const addTick = useCallback(
    (index: number, checked: boolean, saved: SavedVersions) => {
      const shown = latest.current;
      if (!shown) return;
      put({
        ...shown,
        ticks: { ...shown.ticks, [index]: checked },
        version:
          saved.previousSha256 === shown.version ? saved.sha256 : undefined,
      });
    },
    [put],
  );

  /** Show the boxes again as they are saved. */
  const redrawTicks = useCallback(() => {
    const shown = latest.current;
    if (shown) put({ ...shown, ticks: { ...shown.ticks } });
  }, [put]);

  /**
   * Take the text with the ticks in it, if it is what the page shows.
   *
   * @returns False when it isn't: the file has to be rendered again.
   */
  const takeText = useCallback(
    ({ content, sha256 }: FileContent): boolean => {
      const shown = latest.current;
      if (!shown || sha256 === undefined || sha256 !== shown.version)
        return false;
      put({ ...shown, file: { ...shown.file, content, sha256 } });
      return true;
    },
    [put],
  );

  return {
    fileRendered: article?.file ?? null,
    ticks: article?.ticks,
    showArticle,
    addTick,
    redrawTicks,
    takeText,
  };
}
