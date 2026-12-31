/**
 * Task-list checkboxes in rendered Markdown: enabled for insiders who may write the file (disabled otherwise), a click sent to the API as a `toggle-checkbox` mutation. A box always shows its unanswered click, else what is saved, so one that can't be saved goes back.
 */
import { useCallback, useEffect, useLayoutEffect } from 'react';

import { expectedForBox } from '@/components/blockHoverDom';
import { mayWriteFile } from '@/lib/accessLevel';
import type { FileContent } from '@/lib/apiTypes';
import type { Click } from '@/lib/clickQueue';
import type { DocumentTicks } from '@/lib/documentEdits';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

import { useLatestRef } from './useLatestRef';

const BOX = 'input[type="checkbox"][data-checkbox-index]';

const indexOf = (box: HTMLInputElement): number =>
  parseInt(box.getAttribute('data-checkbox-index') ?? '', 10);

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
  const mayWrite = mayWriteFile(file);
  const { saved, queue } = ticks;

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
      // The HTML's own state is what was saved when it was read.
      cb.checked =
        queue.newest(reqPath, index) ?? saved?.[index] ?? cb.defaultChecked;
      if (mayWrite) {
        cb.removeAttribute('disabled');
        cb.disabled = false;
        cb.style.cursor = 'pointer';
      } else {
        cb.setAttribute('disabled', '');
        cb.disabled = true;
        cb.style.cursor = '';
      }
    });
  }, [articleRef, mayWrite, reqPath, queue, saved]);

  // With each reading, as `saved` is a new object then. Also when its HTML is
  // the same: React leaves the DOM alone, and with it what was clicked there.
  useLayoutEffect(showBoxes, [showBoxes]);

  const latest = useLatestRef({ content: file.content, ticks, onError });

  // Delegated change handler on the article element — survives innerHTML
  // replacement because it's bound to the stable parent, not individual
  // checkbox nodes. Uses native addEventListener rather than React's onChange
  // because the checkboxes are injected via dangerouslySetInnerHTML and we
  // need guaranteed compatibility with mobile WebViews.
  useEffect(() => {
    const el = articleRef.current;
    if (!el || !mayWrite) return;

    async function save(
      click: Click,
      expected: string | undefined,
      page: typeof latest.current,
    ) {
      const { queue, add, fail, settle } = page.ticks;
      const { index, checked } = click;
      try {
        const versions = await queue.send(click, () =>
          server.fileMutate({
            '*': reqPath,
            action: 'toggle-checkbox',
            index,
            checked,
            expected,
          }),
        );
        add(index, checked, versions);
      } catch (e: unknown) {
        fail();
        page.onError(errorMessage(e));
      }
      // After a failure too: an answer that was lost may have been a save.
      if (!queue.isWaiting(reqPath)) void settle();
    }

    function handleChange(e: Event) {
      const { target } = e;
      if (!(target instanceof HTMLInputElement) || !target.matches(BOX)) return;
      const { checked } = target;
      const page = latest.current;
      // The task the person sees: another one can be in its place by now.
      const expected = expectedForBox(target, page.content ?? '');
      void save({ reqPath, index: indexOf(target), checked }, expected, page);
    }

    el.addEventListener('change', handleChange);
    return () => {
      el.removeEventListener('change', handleChange);
    };
  }, [articleRef, mayWrite, reqPath, latest]);
}
