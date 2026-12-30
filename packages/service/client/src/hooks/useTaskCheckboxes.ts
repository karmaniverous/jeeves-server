/**
 * Task-list checkboxes in rendered Markdown: enabled for insiders (disabled otherwise) whenever the HTML changes, and a click sent to the API as a `toggle-checkbox` mutation. A box that can't be saved goes back to what is saved.
 */
import { useCallback, useEffect, useLayoutEffect } from 'react';

import type { DocumentEdits } from '@/lib/documentEdits';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

import { useLatestRef } from './useLatestRef';

/** The file's page, for the boxes. */
interface TickedPage extends Pick<DocumentEdits, 'refetch' | 'onError'> {
  /** `sha256` of the text the page holds. */
  version: string | undefined;
}

/** A box that was clicked. */
interface ClickedBox {
  /** What is saved. */
  saved: boolean;
  /** Its clicks that the server hasn't answered yet. */
  unanswered: number;
}

/**
 * Wire the checkboxes of the article in `articleRef`.
 *
 * @param articleRef - The rendered article.
 * @param html - The rendered HTML (re-applied on change).
 * @param isInsider - Whether the viewer may toggle them.
 * @param reqPath - The file's browse path.
 * @param tickedPage - What the page holds, and how to tell it.
 */
export function useTaskCheckboxes(
  articleRef: React.RefObject<HTMLElement | null>,
  html: string | null | undefined,
  isInsider: boolean | undefined,
  reqPath: string,
  tickedPage: TickedPage,
): void {
  const page = useLatestRef(tickedPage);
  // Enable/disable checkboxes — runs via useLayoutEffect (synchronous, before
  // paint) so checkboxes are interactive as soon as the DOM is visible.
  // Uses removeAttribute to strip the HTML content attribute, not just the IDL
  // property — mobile WebViews (e.g. Slack) may not reflect .disabled=false
  // to the content attribute, leaving the checkbox visually enabled but
  // unresponsive to taps.
  const enableCheckboxes = useCallback(
    (el: HTMLElement) => {
      const checkboxes = el.querySelectorAll<HTMLInputElement>(
        'input[type="checkbox"][data-checkbox-index]',
      );
      checkboxes.forEach((cb) => {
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
    },
    [isInsider],
  );

  useLayoutEffect(() => {
    const el = articleRef.current;
    if (el) enableCheckboxes(el);
  }, [articleRef, html, enableCheckboxes]);

  // Delegated change handler on the article element — survives innerHTML
  // replacement because it's bound to the stable parent, not individual
  // checkbox nodes. Uses native addEventListener rather than React's onChange
  // because the checkboxes are injected via dangerouslySetInnerHTML and we
  // need guaranteed compatibility with mobile WebViews.
  useEffect(() => {
    const el = articleRef.current;
    if (!el || !isInsider) return;

    const boxes = new Map<HTMLInputElement, ClickedBox>();
    /** Saves go one at a time, so they reach the file in the order of the clicks. */
    let lastSave = Promise.resolve();
    let unanswered = 0;
    let anySaved = false;
    /** The version the article shows, saved clicks included; undefined once somebody else's change came between. */
    let shown: string | undefined;

    async function save(
      target: HTMLInputElement,
      index: number,
      checked: boolean,
      box: ClickedBox,
    ) {
      try {
        const reply = await server.fileMutate({
          '*': reqPath,
          action: 'toggle-checkbox',
          index,
          checked,
        });
        box.saved = checked;
        anySaved = true;
        shown = reply.previousSha256 === shown ? reply.sha256 : undefined;
      } catch (e: unknown) {
        // A newer click on the box decides what it shows.
        if (box.unanswered === 1) target.checked = box.saved;
        page.current.onError(errorMessage(e));
      }
      box.unanswered -= 1;
      if (box.unanswered === 0) boxes.delete(target);
      unanswered -= 1;
      if (unanswered === 0 && anySaved) {
        anySaved = false;
        void page.current.refetch(shown);
      }
    }

    function handleChange(e: Event) {
      const target = e.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (target.type !== 'checkbox') return;
      const indexAttr = target.getAttribute('data-checkbox-index');
      if (indexAttr === null) return;
      const index = parseInt(indexAttr, 10);
      const checked = target.checked;
      const box = boxes.get(target) ?? { saved: !checked, unanswered: 0 };
      box.unanswered += 1;
      boxes.set(target, box);
      if (unanswered === 0) shown = page.current.version;
      unanswered += 1;
      lastSave = lastSave.then(() => save(target, index, checked, box));
    }

    el.addEventListener('change', handleChange);
    return () => {
      el.removeEventListener('change', handleChange);
    };
  }, [articleRef, isInsider, reqPath, page]);
}
