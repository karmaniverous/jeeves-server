/**
 * Browser-test harness of the file and folder operation controls (Decision 39): mounts the row menu, the file page's buttons or the New file / New folder toolbar in the page, and finds what the tests click and read in the whole document (dialogs and menus render in portals). A preview the fake `dryRun` answers, and a server error as the SDK throws it. The caller mocks `@/lib/server`. Test-only.
 */
import type { PathOperationPreview } from '@karmaniverous/jeeves-server-core';
import { ServerError } from '@karmaniverous/jeeves-server-sdk';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { EntryActions, type OperationDone } from '@/components/EntryActions';
import { NewEntryButtons } from '@/components/NewEntryButtons';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** A preview of `paths` (4 entries, 5 bytes). */
export const preview = (
  paths: string[],
  crossDrive = false,
): PathOperationPreview => ({
  dryRun: true,
  paths,
  entries: 4,
  bytes: 5,
  crossDrive,
});

/**
 * A server error as the SDK throws it.
 *
 * @param status - HTTP status.
 * @param code - The server's code.
 * @param message - Its message.
 * @returns The error.
 */
export const serverError = (status: number, code: string, message: string) =>
  new ServerError({ status, code, message });

/** What a mounted control reported. */
export const reported: { done: OperationDone[]; created: string[] } = {
  done: [],
  created: [],
};

let unmountCurrent: () => void = () => undefined;

/**
 * Mount the operation controls of `path`.
 *
 * @param what - `menu` (a listing row), `buttons` (the file page) or
 *   `toolbar` (New file and New folder in the folder `path`).
 * @param path - The entry's (or folder's) browse path.
 */
export async function mountControls(
  what: 'menu' | 'buttons' | 'toolbar',
  path: string,
): Promise<void> {
  reported.done = [];
  reported.created = [];
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      what === 'toolbar'
        ? createElement(NewEntryButtons, {
            folder: path,
            onCreated: (_kind, created) => {
              reported.created.push(created);
            },
          })
        : createElement(EntryActions, {
            path,
            variant: what,
            onDone: (done) => {
              reported.done.push(done);
            },
          }),
    );
    await Promise.resolve();
  });
  unmountCurrent = () => {
    act(() => {
      root.unmount();
    });
    host.remove();
  };
}

/** Unmount the controls. */
export function unmountControls(): void {
  unmountCurrent();
}

/**
 * The button (or menu item) whose text or label is `label`: in the open
 * dialog when there is one, else anywhere in the page.
 *
 * @param label - Its text or `aria-label`.
 * @returns It, if shown.
 */
export const control = (label: string): HTMLElement | undefined =>
  [
    ...(dialog() ?? document.body).querySelectorAll<HTMLElement>(
      'button, [role="menuitem"]',
    ),
  ].find(
    (el) =>
      el.textContent.trim() === label ||
      el.getAttribute('aria-label') === label,
  );

/** The dialog shown, if any. */
export const dialog = (): HTMLElement | null =>
  document.body.querySelector('[role="alertdialog"]');

/** The dialog's consequence lines. */
export const consequences = (): string[] =>
  [...document.body.querySelectorAll('[aria-label="What happens"] li')].map(
    (li) => li.textContent,
  );

/** The alert text shown, if any. */
export const alertText = (): string =>
  document.body.querySelector('[role="alert"]')?.textContent ?? '';

/** The name input. */
export const nameInput = (): HTMLInputElement | null =>
  document.body.querySelector('input[aria-label="Name"]');
