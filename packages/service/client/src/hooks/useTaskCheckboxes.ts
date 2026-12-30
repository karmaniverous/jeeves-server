/**
 * Task-list checkboxes in rendered Markdown: enabled for insiders (disabled otherwise), a click sent to the API as a `toggle-checkbox` mutation. A box always shows its unanswered click, else what is saved, so one that can't be saved goes back.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

import type { FileContent } from '@/lib/apiTypes';
import type { DocumentTicks } from '@/lib/documentEdits';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

import { useLatestRef } from './useLatestRef';

const BOX = 'input[type="checkbox"][data-checkbox-index]';

const indexOf = (box: HTMLInputElement): number =>
  parseInt(box.getAttribute('data-checkbox-index') ?? '', 10);

/** A click that the server hasn't answered yet. */
interface Click {
  index: number;
  checked: boolean;
}

/**
 * Wire the checkboxes of the article in `articleRef`.
 *
 * @param articleRef - The rendered article.
 * @param file - The reading it shows (applied again with each new one).
 * @param reqPath - The file's browse path.
 * @param ticks - The saved ticks, and what a click does to them.
 * @param onError - Show why a box wasn't saved.
 */
export function useTaskCheckboxes(
  articleRef: React.RefObject<HTMLElement | null>,
  file: FileContent,
  reqPath: string,
  ticks: DocumentTicks,
  onError: (message: string) => void,
): void {
  const { isInsider } = file;
  const { saved } = ticks;
  /** Clicks without an answer, oldest first. */
  const unanswered = useRef<Click[]>([]);

  // Enable/disable checkboxes and show their state — runs via useLayoutEffect
  // (synchronous, before paint) so checkboxes are interactive as soon as the
  // DOM is visible. Uses removeAttribute to strip the HTML content attribute,
  // not just the IDL property — mobile WebViews (e.g. Slack) may not reflect
  // .disabled=false to the content attribute, leaving the checkbox visually
  // enabled but unresponsive to taps.
  const showBoxes = useCallback(() => {
    const el = articleRef.current;
    if (!el) return;
    el.querySelectorAll<HTMLInputElement>(BOX).forEach((cb) => {
      const index = indexOf(cb);
      const click = unanswered.current.filter((c) => c.index === index).at(-1);
      // The HTML's own state is what was saved when it was read.
      cb.checked = click?.checked ?? saved?.[index] ?? cb.defaultChecked;
      if (isInsider) {
        cb.removeAttribute('disabled');
        cb.disabled = false;
        cb.style.cursor = 'pointer';
      } else {
        cb.setAttribute('disabled', '');
        cb.disabled = true;
        cb.style.cursor = '';
      }
    });
  }, [articleRef, isInsider, saved]);

  // With each reading, as `saved` is a new object then. Also when its HTML is
  // the same: React leaves the DOM alone, and with it what was clicked there.
  useLayoutEffect(showBoxes, [showBoxes]);

  const latest = useLatestRef({ showBoxes, ticks, onError });

  // Delegated change handler on the article element — survives innerHTML
  // replacement because it's bound to the stable parent, not individual
  // checkbox nodes. Uses native addEventListener rather than React's onChange
  // because the checkboxes are injected via dangerouslySetInnerHTML and we
  // need guaranteed compatibility with mobile WebViews.
  useEffect(() => {
    const el = articleRef.current;
    if (!el || !isInsider) return;

    const clicks: Click[] = [];
    unanswered.current = clicks;
    /** Saves go one at a time, so they reach the file in the order of the clicks. */
    let lastSave = Promise.resolve();

    async function save(click: Click, page: typeof latest.current) {
      try {
        const versions = await server.fileMutate({
          '*': reqPath,
          action: 'toggle-checkbox',
          ...click,
        });
        page.ticks.add(click.index, click.checked, versions);
        clicks.shift();
      } catch (e: unknown) {
        clicks.shift();
        latest.current.showBoxes();
        page.onError(errorMessage(e));
      }
      // After a failure too: an answer that was lost may have been a save.
      if (clicks.length === 0) void page.ticks.settle();
    }

    function handleChange(e: Event) {
      const { target } = e;
      if (!(target instanceof HTMLInputElement) || !target.matches(BOX)) return;
      const click = { index: indexOf(target), checked: target.checked };
      const page = latest.current;
      clicks.push(click);
      lastSave = lastSave.then(() => save(click, page));
    }

    el.addEventListener('change', handleChange);
    return () => {
      el.removeEventListener('change', handleChange);
    };
  }, [articleRef, isInsider, reqPath, latest]);
}
