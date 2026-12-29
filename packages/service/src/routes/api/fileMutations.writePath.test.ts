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

  it(
    'leaves the old content and no temporary file when the write fails',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A change that fails half way destroys the file.',
      },
    },
    async () => {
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
    },
  );
});
