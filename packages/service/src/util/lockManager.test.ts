/**
 * Concurrency tests of the path lock manager (Decision 39, "Locks"): file
 * locks, tree locks, two spellings of one path, ordering and release.
 */

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { activeKeyCount } from './keyedLock.js';
import { withFileLock, withTreeLock } from './lockManager.js';

const root = path.resolve('/locks-test');
const at = (...parts: string[]) => path.join(root, ...parts);
/** A path spelled as given: `path.join` would normalise it. */
const spelled = (...parts: string[]) => [root, ...parts].join(path.sep);

/** A promise the test opens by hand. */
function gate() {
  let open: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

/** Let every pending grant and callback run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** Run `held` under a lock that stays held until the returned `open`. */
function hold(lock: (fn: () => Promise<void>) => Promise<void>) {
  const { promise, open } = gate();
  const done = lock(() => promise);
  return { open, done };
}

describe('withFileLock', () => {
  it('runs one file lock at a time on a file', async () => {
    const log: string[] = [];
    const first = hold((fn) => withFileLock(at('a.md'), fn));
    const second = withFileLock(at('a.md'), () => {
      log.push('second');
      return Promise.resolve();
    });
    await settle();
    expect(log).toEqual([]);
    first.open();
    await Promise.all([first.done, second]);
    expect(log).toEqual(['second']);
  });

  it('shares one lock between two spellings of a path', async () => {
    const log: string[] = [];
    const first = hold((fn) => withFileLock(at('a.md'), fn));
    const second = withFileLock(spelled('sub', '..', '.', 'a.md'), () => {
      log.push('second');
      return Promise.resolve();
    });
    await settle();
    expect(log).toEqual([]);
    first.open();
    await Promise.all([first.done, second]);
    expect(log).toEqual(['second']);
  });

  // Only Windows names one file by two cases; elsewhere they are two files.
  it.skipIf(process.platform !== 'win32')(
    'shares one lock between two cases of a path (Windows)',
    async () => {
      const log: string[] = [];
      const first = hold((fn) => withFileLock(at('Docs', 'A.md'), fn));
      const second = withFileLock(at('docs', 'a.MD'), () => {
        log.push('second');
        return Promise.resolve();
      });
      await settle();
      expect(log).toEqual([]);
      first.open();
      await Promise.all([first.done, second]);
      expect(log).toEqual(['second']);
    },
  );

  it('runs locks on two files of one folder side by side', async () => {
    const log: string[] = [];
    const first = hold((fn) => withFileLock(at('docs', 'a.md'), fn));
    await withFileLock(at('docs', 'b.md'), () => {
      log.push('b');
      return Promise.resolve();
    });
    expect(log).toEqual(['b']);
    first.open();
    await first.done;
  });

  it('gives the lock back when the work fails', async () => {
    await expect(
      withFileLock(at('a.md'), () => Promise.reject(new Error('boom'))),
    ).rejects.toThrow('boom');
    await expect(
      withFileLock(at('a.md'), () => Promise.resolve('next')),
    ).resolves.toBe('next');
    expect(activeKeyCount()).toBe(0);
  });
});

describe('withTreeLock', () => {
  it('waits for an edit beneath the folder to finish', async () => {
    const log: string[] = [];
    const edit = hold((fn) => withFileLock(at('docs', 'sub', 'a.md'), fn));
    const tree = withTreeLock([at('docs')], () => {
      log.push('tree');
      return Promise.resolve();
    });
    await settle();
    expect(log).toEqual([]);
    edit.open();
    await Promise.all([edit.done, tree]);
    expect(log).toEqual(['tree']);
  });

  it('holds back edits that start after it, even beside a running edit', async () => {
    const log: string[] = [];
    const running = hold((fn) => withFileLock(at('docs', 'a.md'), fn));
    const tree = withTreeLock([at('docs')], () => {
      log.push('tree');
      return Promise.resolve();
    });
    const later = withFileLock(at('docs', 'b.md'), () => {
      log.push('later edit');
      return Promise.resolve();
    });
    await settle();
    expect(log).toEqual([]);
    running.open();
    await Promise.all([running.done, tree, later]);
    expect(log).toEqual(['tree', 'later edit']);
  });

  it('waits for a tree lock on a folder above or beneath', async () => {
    const log: string[] = [];
    const outer = hold((fn) => withTreeLock([at('docs')], fn));
    const inner = withTreeLock([at('docs', 'sub')], () => {
      log.push('inner');
      return Promise.resolve();
    });
    await settle();
    expect(log).toEqual([]);
    outer.open();
    await Promise.all([outer.done, inner]);

    const deep = hold((fn) => withTreeLock([at('docs', 'sub')], fn));
    const above = withTreeLock([at('docs')], () => {
      log.push('above');
      return Promise.resolve();
    });
    await settle();
    expect(log).toEqual(['inner']);
    deep.open();
    await Promise.all([deep.done, above]);
    expect(log).toEqual(['inner', 'above']);
  });

  it('locks the destination of a copy or move as well', async () => {
    const log: string[] = [];
    const edit = hold((fn) => withFileLock(at('dest', 'a.md'), fn));
    const move = withTreeLock([at('src'), at('dest')], () => {
      log.push('move');
      return Promise.resolve();
    });
    await settle();
    expect(log).toEqual([]);
    edit.open();
    await Promise.all([edit.done, move]);
    expect(log).toEqual(['move']);
  });

  it.each([
    ['after', [['docs', 'sub'], ['docs']]],
    ['before', [['docs'], ['docs', 'sub']]],
  ])(
    'keeps a folder exclusive when named %s a path beneath it',
    async (_order, parts) => {
      const log: string[] = [];
      const tree = hold((fn) =>
        withTreeLock(
          parts.map((p) => at(...p)),
          fn,
        ),
      );
      const edit = withFileLock(at('docs', 'a.md'), () => {
        log.push('edit');
        return Promise.resolve();
      });
      await settle();
      expect(log).toEqual([]);
      tree.open();
      await Promise.all([tree.done, edit]);
      expect(log).toEqual(['edit']);
    },
  );

  it('leaves a folder whose name only starts the same alone', async () => {
    const log: string[] = [];
    const tree = hold((fn) => withTreeLock([at('docs')], fn));
    await withFileLock(at('docs2', 'a.md'), () => {
      log.push('docs2');
      return Promise.resolve();
    });
    expect(log).toEqual(['docs2']);
    tree.open();
    await tree.done;
  });

  it('never deadlocks two operations naming the same paths in opposite orders', async () => {
    const edits = [at('a', 'x.md'), at('b', 'y.md')].map((file) =>
      hold((fn) => withFileLock(file, fn)),
    );
    const one = withTreeLock([at('a'), at('b')], () => Promise.resolve(1));
    const two = withTreeLock([at('b'), at('a')], () => Promise.resolve(2));
    await settle();
    for (const edit of edits) edit.open();
    await expect(Promise.all([one, two])).resolves.toEqual([1, 2]);
    expect(activeKeyCount()).toBe(0);
  });
});
