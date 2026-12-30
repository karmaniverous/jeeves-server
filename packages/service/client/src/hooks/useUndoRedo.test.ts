import { ServerError } from '@karmaniverous/jeeves-server-sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UndoProvider } from '@/lib/UndoContext';
import { editStep } from '@/lib/undoState';
import { useUndo } from '@/lib/useUndo';
import { createElement, mountComponent, settle } from '@/test/reactHarness';

/** The file as the server holds it, and what happens right after it is read. */
const file = vi.hoisted(() => ({
  text: '',
  afterRead: undefined as (() => void) | undefined,
}));
const versionOf = (text: string) => `version of <${text}>`;

vi.mock('@/lib/server', () => ({
  server: {
    fileContent: () => {
      const reply = { content: file.text, sha256: versionOf(file.text) };
      file.afterRead?.();
      return Promise.resolve(reply);
    },
    fileWrite: (input: { content: string; expectedSha256?: string }) => {
      if (
        input.expectedSha256 !== undefined &&
        input.expectedSha256 !== versionOf(file.text)
      )
        return Promise.reject(
          new ServerError({
            code: 'SERVER_CONFLICT',
            message: 'The file changed',
            status: 409,
          }),
        );
      file.text = input.content;
      return Promise.resolve({ ok: true, sha256: versionOf(file.text) });
    },
  },
}));

const { useUndoRedo } = await import('./useUndoRedo');

const onError = vi.fn();
const refetch = () => Promise.resolve();

/** A page with undo and redo on it; `edit` saves a block edit made on `read`. */
async function openPage() {
  let page: ReturnType<typeof useUndoRedo> | undefined;
  let pushUndo: ReturnType<typeof useUndo>['pushUndo'] | undefined;
  function Page() {
    page = useUndoRedo('j/a.md', refetch, onError);
    pushUndo = useUndo().pushUndo;
    return null;
  }
  const mounted = await mountComponent(
    () => createElement(UndoProvider, null, createElement(Page)),
    {},
  );
  return {
    edit: (read: string, saved: string) =>
      settle(() => {
        pushUndo?.(
          'j/a.md',
          editStep(
            { content: read, sha256: versionOf(read) },
            {
              previousSha256: versionOf(file.text),
              sha256: versionOf(saved),
            },
          ),
        );
        file.text = saved;
      }),
    undo: () => settle(() => page?.onUndo()),
    redo: () => settle(() => page?.onRedo()),
    unmount: mounted.unmount,
  };
}

type Page = Awaited<ReturnType<typeof openPage>>;

describe('useUndoRedo', () => {
  beforeEach(() => {
    file.text = 'one';
    file.afterRead = undefined;
    onError.mockClear();
  });

  it.each<[string, (page: Page) => Promise<void>, string, string]>([
    [
      'an undo, when the file had changed before the edit',
      async (page) => {
        file.text = 'one, theirs';
        await page.edit('one', 'ONE, theirs');
        await page.undo();
      },
      'ONE, theirs',
      'This file had changed before your edit. Undoing the edit would remove that change too, so nothing was undone.',
    ],
    [
      'an undo, when anything changed the file after the edit',
      async (page) => {
        await page.edit('one', 'ONE');
        file.text = 'ONE, later';
        await page.undo();
      },
      'ONE, later',
      'This file changed after the edit you want to undo, so nothing was undone.',
    ],
    [
      'an undo, when the file changes just before it is written',
      async (page) => {
        await page.edit('one', 'ONE');
        file.afterRead = () => {
          file.text = 'ONE, later';
        };
        await page.undo();
      },
      'ONE, later',
      'This file changed after the edit you want to undo, so nothing was undone.',
    ],
    [
      'a redo, when anything changed the file after the undo',
      async (page) => {
        await page.edit('one', 'ONE');
        await page.undo();
        file.text = 'one, later';
        await page.redo();
      },
      'one, later',
      'This file changed after your undo, so nothing was redone.',
    ],
  ])(
    'refuses %s, and says why',
    {
      meta: {
        harm: 'data-loss',
        catches:
          "An undo or redo erases somebody else's change, or a later one of the person's own.",
      },
    },
    async (_name, act, left, reason) => {
      const page = await openPage();
      await act(page);
      expect(file.text).toBe(left);
      expect(onError).toHaveBeenCalledExactlyOnceWith(reason);
      await page.unmount();
    },
  );

  it(
    'gives back each text of several edits, an empty one too, in both directions',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A step is recorded with the wrong text or version, so an earlier text cannot be brought back.',
      },
    },
    async () => {
      const page = await openPage();
      await page.edit('one', 'two');
      await page.edit('two', '');
      const seen: string[] = [];
      for (const go of [
        page.undo,
        page.undo,
        page.redo,
        page.redo,
        page.undo,
      ]) {
        await go();
        seen.push(file.text);
      }
      expect(seen).toEqual(['two', 'one', 'two', '', 'two']);
      expect(onError).not.toHaveBeenCalled();
      await page.unmount();
    },
  );
});
