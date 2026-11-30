/**
 * The block-edit conflict check: `expected` turns a concurrent change into
 * 409 `SERVER_CONFLICT` with nothing written.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { serverError } from '../../testing/testApp.js';
import { createReply, setupRoute } from './fileMutations.testHelpers.js';
import { CONFLICT_MESSAGE } from './mutationChecks.js';

vi.mock('../../config/index.js', () => ({
  getConfig: vi.fn(() => ({ roots: {} })),
}));

let mockFsPath: string | null = null;
vi.mock('../../util/platform.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRoots: vi.fn(() => []),
  urlPathToFs: vi.fn(() => mockFsPath),
}));

let tmpDir: string;
let testFile: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-fidelity-'));
  testFile = path.join(tmpDir, 'test.md');
  mockFsPath = testFile;
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

/** Apply one mutation to the test file; its status and body. */
async function mutate(body: Record<string, unknown>) {
  const handler = await setupRoute();
  const reply = createReply();
  await handler(
    { accessMode: 'insider', params: { '*': 'any/test.md' }, body },
    reply,
  );
  return { status: reply.statusCode, body: reply.sentData };
}

describe('expected: concurrent changes are 409 SERVER_CONFLICT', () => {
  const DOC = 'a\r\nb\r\n| x | y |\r\n|---|---|\r\n| 1 | 2 |\r\n';
  const CONFLICT = {
    status: 409,
    body: serverError('SERVER_CONFLICT', CONFLICT_MESSAGE),
  };

  it.each([
    [
      'edit-block',
      { action: 'edit-block', startLine: 1, endLine: 2, content: 'z' },
      'a\nb',
    ],
    [
      'delete-block',
      { action: 'delete-block', startLine: 1, endLine: 2 },
      'a\nb',
    ],
    [
      'insert-block',
      { action: 'insert-block', atLine: 2, position: 'after', content: 'z' },
      'b',
    ],
    [
      'edit-cell',
      { action: 'edit-cell', line: 5, col: 0, content: 'z' },
      '| 1 | 2 |',
    ],
  ])(
    '%s writes when the lines read as expected',
    async (_name, body, expected) => {
      fs.writeFileSync(testFile, DOC);
      expect((await mutate({ ...body, expected })).status).toBe(200);
      expect(fs.readFileSync(testFile, 'utf8')).not.toBe(DOC);
    },
  );

  it.each([
    [
      'edit-block',
      { action: 'edit-block', startLine: 1, endLine: 2, content: 'z' },
    ],
    ['delete-block', { action: 'delete-block', startLine: 1, endLine: 2 }],
    [
      'insert-block',
      { action: 'insert-block', atLine: 2, position: 'after', content: 'z' },
    ],
    ['edit-cell', { action: 'edit-cell', line: 5, col: 0, content: 'z' }],
  ])('%s refuses when they changed, writing nothing', async (_name, body) => {
    fs.writeFileSync(testFile, DOC);
    expect(await mutate({ ...body, expected: 'stale' })).toMatchObject(
      CONFLICT,
    );
    expect(fs.readFileSync(testFile, 'utf8')).toBe(DOC);
  });

  it('matches regardless of the caller\u2019s line endings', async () => {
    fs.writeFileSync(testFile, DOC);
    const res = await mutate({
      action: 'delete-block',
      startLine: 1,
      endLine: 2,
      expected: 'a\r\nb',
    });
    expect(res.status).toBe(200);
  });

  it('is 409, not 400, when the lines no longer exist', async () => {
    fs.writeFileSync(testFile, 'a\n');
    // Even when the missing lines would read as the empty expected text.
    expect(
      await mutate({
        action: 'delete-block',
        startLine: 4,
        endLine: 4,
        expected: '',
      }),
    ).toMatchObject(CONFLICT);
    expect(
      await mutate({
        action: 'edit-block',
        startLine: 4,
        endLine: 5,
        content: 'z',
        expected: 'x',
      }),
    ).toMatchObject(CONFLICT);
  });

  it('without expected, edits as before', async () => {
    fs.writeFileSync(testFile, DOC);
    expect(
      (await mutate({ action: 'delete-block', startLine: 1, endLine: 1 }))
        .status,
    ).toBe(200);
  });
});
