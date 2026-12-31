import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createElement, mountComponent, settle } from '@/test/reactHarness';

const FIRST = '- [ ] one\n- [ ] two\n';

/** The file as the server holds it, its answers to a click, and what it was asked. */
const file = vi.hoisted(() => ({
  text: '',
  /** What happens to each click, in order; after them each one is saved. */
  answers: [] as ((save: () => object) => object | Promise<object>)[],
  /** Held-back renderings: each is answered with what the file was when asked. */
  holdRenderings: false,
  held: [] as (() => void)[],
  clicks: [] as number[],
  down: false,
  renderings: 0,
}));

const versionOf = (text: string) => `version of <${text}>`;
const boxesOf = (text: string) =>
  [...text.matchAll(/\[(.)\]/gu)].map((m) => m[1] === 'x');
/** Tick or untick a box of the file, as anybody could. */
function setBox(index: number, checked: boolean) {
  let i = 0;
  file.text = file.text.replace(/\[.\]/gu, (box) =>
    i++ === index ? (checked ? '[x]' : '[ ]') : box,
  );
}

vi.mock('@/lib/server', () => ({
  server: {
    browse: () => Promise.resolve({ fileName: 'a.md' }),
    fileContent: ({ raw }: { raw?: string }) => {
      if (file.down) return Promise.reject(new Error('server stopped'));
      const reply = {
        type: 'markdown',
        isInsider: true,
        content: file.text,
        sha256: versionOf(file.text),
        html: boxesOf(file.text)
          .map(
            (checked, i) =>
              `<input type="checkbox" data-checkbox-index="${String(i)}"${checked ? ' checked' : ''}>`,
          )
          .join(''),
      };
      if (raw) return Promise.resolve(reply);
      file.renderings += 1;
      if (!file.holdRenderings) return Promise.resolve(reply);
      return new Promise((resolve) => {
        file.held.push(() => {
          resolve(reply);
        });
      });
    },
    fileMutate: async (input: { index: number; checked: boolean }) => {
      file.clicks.push(input.index);
      const save = () => {
        const previousSha256 = versionOf(file.text);
        setBox(input.index, input.checked);
        return { ok: true, previousSha256, sha256: versionOf(file.text) };
      };
      return (file.answers.shift() ?? ((s) => s()))(save);
    },
  },
}));

const { useFileData } = await import('./useFileData');
const { useTaskCheckboxes } = await import('./useTaskCheckboxes');

const onError = vi.fn();
type Data = ReturnType<typeof useFileData>;

interface Holder {
  current: HTMLElement | null;
}

function Article({ data, holder }: { data: Data; holder: Holder }) {
  const shown = data.fileRendered!;
  useTaskCheckboxes(holder, shown, 'j/a.md', data.ticks, onError);
  return createElement('article', {
    ref: holder,
    dangerouslySetInnerHTML: { __html: shown.html! },
  });
}

const NO_PARAMS = new URLSearchParams();

/** The file's page; its article can be taken away and put back, as the tabs do. */
async function openPage() {
  const latest: { data?: Data } = {};
  const holder: Holder = { current: null };
  function Page({ tab }: { tab: string }) {
    const page = useFileData('j/a.md', NO_PARAMS);
    useEffect(() => {
      latest.data = page;
    });
    return tab === 'rendered' && page.fileRendered
      ? createElement(Article, { data: page, holder })
      : null;
  }
  const mounted = await mountComponent(Page, { tab: 'rendered' });
  document.body.append(mounted.container);
  await settle();
  const boxes = () => [...mounted.container.querySelectorAll('input')];
  return {
    /** Click boxes one after the other, without waiting for an answer. */
    click: (...indexes: number[]) =>
      settle(() => {
        for (const i of indexes) boxes()[i].click();
      }),
    shows: () => boxes().map((b) => b.checked),
    tab: (tab: string) => mounted.rerender({ tab }),
    refetch: () => settle(() => void latest.data?.refetch()),
    source: () => latest.data?.fileRendered?.content,
    close: async () => {
      await mounted.unmount();
      mounted.container.remove();
    },
  };
}

const saved = (save: () => object) => save();
const failed = () => Promise.reject(new Error('disk full'));
const unanswered = () => new Promise<object>(() => undefined);
/** An answer that waits until it is let go. */
function held(answer: (save: () => object) => object | Promise<object>) {
  let go: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => {
    go = resolve;
  });
  return {
    answer: (save: () => object) => wait.then(() => answer(save)),
    letGo: () => settle(go),
  };
}

describe('useTaskCheckboxes', () => {
  beforeEach(() => {
    file.text = FIRST;
    file.answers = [];
    file.holdRenderings = false;
    file.held = [];
    file.clicks = [];
    file.down = false;
    file.renderings = 0;
    onError.mockClear();
  });

  describe(
    'a box shows what is saved',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A box shows something else than what is saved.',
      },
    },
    () => {
      it.each([
        ['goes back to what is saved when two clicks fail', [failed, failed]],
        [
          'keeps a click whose answer was lost after the file was written',
          [
            (save: () => object) => {
              save();
              return failed();
            },
          ],
        ],
      ])('%s', async (_name, answers) => {
        const failures = answers.filter((a) => a !== saved).length;
        file.answers = [...answers];
        const page = await openPage();
        await page.click(...answers.map(() => 0));
        expect(page.shows()).toEqual(boxesOf(file.text));
        expect(onError.mock.calls).toEqual(
          Array.from({ length: failures }, () => ['disk full']),
        );
        await page.close();
      });

      it('keeps a newer click when an older one fails', async () => {
        file.answers = [failed, unanswered];
        const page = await openPage();
        await page.click(0, 0, 0);
        expect(page.shows()).toEqual([true, false]);
        await page.close();
      });

      it('goes back to the click that was saved', async () => {
        const second = held(failed);
        file.answers = [saved, second.answer];
        const page = await openPage();
        await page.click(0, 0);
        file.down = true;
        await second.letGo();
        expect(page.shows()).toEqual([true, false]);
        await page.close();
      });

      it('goes back when the server stopped', async () => {
        const page = await openPage();
        file.down = true;
        file.answers = [failed];
        await page.click(0);
        expect(page.shows()).toEqual([false, false]);
        await page.close();
      });

      it('after the article was away, as on the Raw tab', async () => {
        const page = await openPage();
        await page.click(0);
        await page.tab('raw');
        await page.tab('rendered');
        expect(page.shows()).toEqual([true, false]);
        await page.close();
      });

      it('after somebody else unticked it, though the article reads as at first', async () => {
        const page = await openPage();
        await page.click(0);
        setBox(0, false);
        await page.refetch();
        expect(page.shows()).toEqual([false, false]);
        await page.close();
      });

      it('though an older rendering arrives while a later click is being saved', async () => {
        const page = await openPage();
        file.holdRenderings = true;
        await page.refetch();
        file.answers = [saved, unanswered];
        await page.click(0, 1);
        await settle(() => {
          file.held.forEach((render) => {
            render();
          });
        });
        expect(page.shows()).toEqual([true, true]);
        await page.close();
      });
    },
  );

  it(
    'saves one click at a time, in their order, though the Raw tab was open in between',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'Two quick clicks reach the file the other way round, so it keeps the older one.',
      },
    },
    async () => {
      const first = held(saved);
      file.answers = [first.answer];
      const page = await openPage();
      await page.click(0);
      await page.tab('raw');
      await page.tab('rendered');
      expect(page.shows()).toEqual([true, false]);
      await page.click(0);
      expect(file.clicks).toEqual([0]);
      await first.letGo();
      expect(boxesOf(file.text)).toEqual([false, false]);
      expect(page.shows()).toEqual([false, false]);
      await page.close();
    },
  );

  it.each([
    ['only its text', 'when nobody else changed it', FIRST, 1],
    ['its lines too', 'when somebody did', `theirs\n${FIRST}`, 2],
  ])(
    'after two ticks reads %s, %s',
    {
      meta: {
        harm: 'data-loss',
        catches:
          "The text a block edit starts from is older than the ticks, or newer than the article's lines, so an undo or a delete removes something else.",
      },
    },
    async (_what, _when, text, renderings) => {
      const page = await openPage();
      file.text = text;
      await page.click(0, 1);
      expect(page.source()).toBe(file.text);
      expect(page.shows()).toEqual([true, true]);
      expect(file.renderings).toBe(renderings);
      await page.close();
    },
  );
});
