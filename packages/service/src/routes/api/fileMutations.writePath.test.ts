/**
 * Block edits on the write path (Decision 103): each edit that writes logs `file_block_edited` with the path, size and hash of the bytes now on disk, never the content; an edit that is refused logs nothing; a failed write leaves the old content and no temporary file; an edit through a linked folder changes the real file and keeps the link.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createReply,
  loggedEvents,
  setupRoute,
} from './fileMutations.testHelpers.js';

vi.mock('../../config/index.js', () => ({
  getConfig: vi.fn(() => ({ roots: {} })),
}));

let mockFsPath: string | null = null;
vi.mock('../../util/platform.js', () => ({
  getRoots: vi.fn(() => []),
  urlPathToFs: vi.fn(() => mockFsPath),
}));

const sha256 = (bytes: Buffer) =>
  crypto.createHash('sha256').update(bytes).digest('hex');

describe('fileMutate on the write path', () => {
  let tmpDir: string;
  let testFile: string;

  beforeEach(() => {
    loggedEvents.length = 0;
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-mutate-write-'));
    fs.mkdirSync(path.join(tmpDir, 'docs'));
    testFile = path.join(tmpDir, 'docs', 'test.md');
    fs.writeFileSync(testFile, '# Title\r\n- [ ] café\r\n');
    mockFsPath = testFile;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  /** Send one mutation as an insider. */
  async function mutate(body: Record<string, unknown>) {
    const handler = await setupRoute();
    const reply = createReply();
    await handler(
      {
        accessMode: 'insider',
        insiderEmail: 'ann@example.com',
        params: { '*': 'j/docs/test.md' },
        body,
      },
      reply,
    );
    return reply;
  }

  it.each([
    [
      'edit-block',
      { action: 'edit-block', startLine: 1, endLine: 1, content: '# New\n' },
    ],
    ['delete-block', { action: 'delete-block', startLine: 1, endLine: 1 }],
    [
      'insert-block',
      { action: 'insert-block', atLine: 1, position: 'after', content: 'x\n' },
    ],
    ['toggle-checkbox', { action: 'toggle-checkbox', index: 0, checked: true }],
  ])('logs file_block_edited for %s', async (_action, body) => {
    const before = fs.readFileSync(testFile);
    const reply = await mutate(body);
    expect(reply.sentData).toEqual({ ok: true });
    const bytes = fs.readFileSync(testFile);
    expect(bytes.equals(before)).toBe(false);
    expect(loggedEvents).toEqual([
      {
        kind: 'file_block_edited',
        actor: 'ann@example.com',
        path: '/j/docs/test.md',
        size: bytes.length,
        sha256: sha256(bytes),
      },
    ]);
  });

  it('logs nothing for an edit that is refused', async () => {
    const reply = await mutate({
      action: 'edit-block',
      startLine: 9,
      endLine: 9,
      content: 'x\n',
    });
    expect(reply.statusCode).toBe(400);
    expect(loggedEvents).toEqual([]);
  });

  it('leaves the old content and no temporary file when the write fails', async () => {
    const before = fs.readFileSync(testFile);
    vi.spyOn(fs.promises, 'rename').mockRejectedValueOnce(
      new Error('disk full'),
    );
    const reply = await mutate({
      action: 'edit-block',
      startLine: 1,
      endLine: 1,
      content: '# New\n',
    });
    expect(reply.statusCode).toBe(500);
    expect(fs.readFileSync(testFile).equals(before)).toBe(true);
    expect(fs.readdirSync(path.dirname(testFile))).toEqual(['test.md']);
    expect(loggedEvents).toEqual([]);
  });

  it('edits the real file through a linked folder and keeps the link', async () => {
    const link = path.join(tmpDir, 'link');
    fs.symlinkSync(
      path.join(tmpDir, 'docs'),
      link,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    mockFsPath = path.join(link, 'test.md');
    const reply = await mutate({
      action: 'edit-block',
      startLine: 1,
      endLine: 1,
      content: '# New\n',
    });
    expect(reply.sentData).toEqual({ ok: true });
    expect(fs.readFileSync(testFile, 'utf8')).toBe('# New\r\n- [ ] café\r\n');
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readdirSync(path.join(tmpDir, 'docs'))).toEqual(['test.md']);
  });
});
