/**
 * File-operation edges fixed in T30 (#351): a copy or move onto the
 * source's own folder and name answers 409 (findings 5 and 26), a rename to
 * the entry's own name says nothing would change; a rename checks every
 * entry of the tree at its new path against the scopes (finding 6) and runs
 * a move's link checks (finding 11); and the real-path checks run inside
 * the operation's lock, so a link put in place while it waited is caught
 * (finding 10).
 *
 * The link checks run twice: for a link out of every root, and for a link
 * to a folder inside the roots that the caller's scopes deny. On Windows
 * every drive is a root, so a temporary folder is never out of the roots:
 * there only the scopes run, and `underARoot`'s own tests cover a target
 * with no drive letter.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Caller } from './pathOperations.testHelpers.js';

vi.mock('../../config/index.js', async () => {
  const { harnessMocks } = await import('./pathOperations.mockState.js');
  return { getConfig: () => harnessMocks.config };
});
vi.mock('../../services/eventQueue.js', async () => {
  const { harnessMocks } = await import('./pathOperations.mockState.js');
  return { appendEvent: (e: unknown) => harnessMocks.events.push(e) };
});
vi.mock('../../services/listingDetails.js', async () => {
  const { harnessMocks } = await import('./pathOperations.mockState.js');
  return {
    invalidateListing: (p: string) => harnessMocks.invalidated.push(p),
  };
});

const h = await import('./pathOperations.testHelpers.js');
const { withTreeLock } = await import('../../util/lockManager.js');

let app: FastifyInstance;
let outside: string;

beforeEach(async () => {
  h.freshContent();
  h.writeFiles({ 'r/a.md': 'aaa', 'r/sub/b.md': 'bb', 'dest/x.md': 'x' });
  outside = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-outside-'));
  app = await h.operationsApp();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
  h.removeContent();
  fs.rmSync(outside, { recursive: true, force: true });
});

const url = (rel: string) => `/${h.browse(rel)}`;
const codeOf = (res: { status: number; body: Record<string, unknown> }) => [
  res.status,
  res.body.code,
];

describe('onto the source itself', () => {
  it.each([
    ['a file', 'r/a.md', 'r'],
    ['a folder', 'r', ''],
  ])(
    'move of %s into its own folder answers 409, moving nothing',
    async (_l, source, into) => {
      const res = await h.post(app, 'move', source, {
        destination: url(into),
        userConfirmed: true,
      });
      expect(codeOf(res)).toEqual([409, 'SERVER_CONFLICT']);
      expect(h.exists('r/a.md')).toBe(true);
    },
  );

  it('rename to its own name answers 409 saying nothing would change', async () => {
    const res = await h.post(app, 'rename', 'r/a.md', {
      name: 'a.md',
      userConfirmed: true,
    });
    expect(codeOf(res)).toEqual([409, 'SERVER_CONFLICT']);
    expect(res.body.message).toBe(
      `${url('r/a.md')} already has that name: nothing would change`,
    );
  });
});

describe('pathRename trees', () => {
  it('refuses a child a deny hides under the new name only (403, naming it), renaming nothing', async () => {
    const scoped = await h.operationsApp({
      scopes: {
        allow: ['/**'],
        deny: [`${url('r2')}/sub/**`],
        explicitAllow: [],
        explicitDeny: [],
      },
    });
    const res = await h.post(scoped, 'rename', 'r', {
      name: 'r2',
      userConfirmed: true,
    });
    await scoped.close();
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(
      /^Path is outside your access scope \(.*\/sub/,
    );
    expect([h.exists('r/a.md'), h.exists('r2')]).toEqual([true, false]);
  });
});

/**
 * Hold the tree lock on a folder while `swap` runs, start `send` meanwhile,
 * then release: the operation's checks see the swapped file system.
 */
async function whileLocked(
  rel: string,
  send: () => Promise<{ status: number; body: Record<string, unknown> }>,
  swap: () => void,
) {
  let release: () => void = () => undefined;
  const held = withTreeLock(
    [path.join(h.content, rel)],
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const running = send();
  await new Promise((resolve) => setTimeout(resolve, 50));
  swap();
  release();
  await held;
  return running;
}

describe('real-path checks inside the lock', () => {
  it('copy refuses a destination swapped for a link into its own source while it waited', async () => {
    h.writeFiles({ 'lnk/keep.md': 'k' });
    const res = await whileLocked(
      'lnk',
      () => h.post(app, 'copy', 'r', { destination: url('lnk'), name: 'x' }),
      () => {
        fs.rmSync(path.join(h.content, 'lnk'), { recursive: true });
        h.linkFolder(path.join(h.content, 'r', 'sub'), 'lnk');
      },
    );
    expect(codeOf(res)).toEqual([400, 'SERVER_INVALID_PATH']);
    expect(h.exists('r/sub/x')).toBe(false);
  });
});

/** A place a link may lead that every operation must refuse. */
interface Escape {
  /** How the test names it. */
  name: string;
  /** True where the file system can't make it (see the file's comment). */
  skip: boolean;
  /** The folder the link leads to. */
  target: () => string;
  /** The caller of the app. */
  caller: () => Caller;
}

const escapes: Escape[] = [
  {
    name: 'out of every root',
    skip: process.platform === 'win32',
    target: () => outside,
    caller: () => ({}),
  },
  {
    name: 'to a folder the caller’s scopes deny',
    skip: false,
    target: () => path.join(h.content, 'secret'),
    caller: () => ({
      scopes: {
        allow: ['/**'],
        deny: [url('secret'), `${url('secret')}/**`],
        explicitAllow: [],
        explicitDeny: [],
      },
    }),
  },
];

describe.each(escapes)('a link $name', (escape) => {
  const OUT = ['SERVER_OUT_OF_SCOPE', 403];
  // Spelt by hand: the harness's url() would follow the link.
  const linked = () => url('dest').replace(/dest$/, 'out');
  let target: string;
  let caller: FastifyInstance;
  beforeEach(async (ctx) => {
    if (escape.skip) ctx.skip();
    target = escape.target();
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, 'x.md'), 'x');
    h.linkFolder(target, 'out');
    caller = await h.operationsApp(escape.caller());
  });
  afterEach(async () => {
    if (!escape.skip) await caller.close();
  });

  it('pathRename refuses a folder holding it, as a move does', async () => {
    h.linkFolder(target, 'r/out');
    for (const [route, body] of [
      ['move', { destination: url('dest') }],
      ['rename', { name: 'r2' }],
    ] as const) {
      const res = await h.post(caller, route, 'r', {
        ...body,
        userConfirmed: true,
      });
      expect([route, res.body.code, res.status]).toEqual([route, ...OUT]);
    }
    expect(h.exists('r/a.md')).toBe(true);
  });

  it.each([
    [
      'fileCreate',
      () => h.post(caller, 'create-file', 'r/sub/new.md', { content: 'x' }),
    ],
    ['fileUpload', () => h.upload(caller, 'r/sub/new.md', Buffer.from('x'))],
    [
      'directoryCreate',
      () => h.post(caller, 'create-directory', 'r/sub/new', {}),
    ],
  ] as const)(
    '%s refuses a folder swapped for it while it waited',
    async (_route, send) => {
      const res = await whileLocked('r/sub', send, () => {
        fs.rmSync(path.join(h.content, 'r', 'sub'), { recursive: true });
        h.linkFolder(target, 'r/sub');
      });
      expect([res.body.code, res.status]).toEqual(OUT);
      expect(fs.readdirSync(target)).toEqual(['x.md']);
    },
  );

  it.each([
    ['delete a file behind it', 'delete', 'out/x.md', () => ({})],
    [
      'copy from behind it',
      'copy',
      'out/x.md',
      () => ({ destination: url('dest') }),
    ],
    ['copy into it', 'copy', 'r/a.md', () => ({ destination: linked() })],
    ['move into it', 'move', 'r/a.md', () => ({ destination: linked() })],
    ['rename behind it', 'rename', 'out/x.md', () => ({ name: 'y.md' })],
    ['directoryCreate in it', 'create-directory', 'out/new', () => ({})],
  ] as const)('refuses to %s (403)', async (_what, route, rel, body) => {
    const confirm = route === 'copy' ? {} : { userConfirmed: true };
    const res = await h.post(caller, route, rel, { ...body(), ...confirm });
    expect([res.body.code, res.status]).toEqual(OUT);
    expect(fs.readdirSync(target).sort()).toEqual(['x.md']);
    expect(h.exists('r/a.md')).toBe(true);
  });
});
