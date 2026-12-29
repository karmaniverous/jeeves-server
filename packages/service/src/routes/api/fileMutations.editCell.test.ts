import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createReply, setupRoute } from './fileMutations.testHelpers.js';

vi.mock('../../config/index.js', () => ({
  getConfig: vi.fn(() => ({ roots: {} })),
}));

let mockFsPath: string | null = null;
vi.mock('../../util/platform.js', () => ({
  getRoots: vi.fn(() => []),
  urlPathToFs: vi.fn(() => mockFsPath),
}));

describe('fileMutationHandlers.fileMutate', () => {
  let tmpDir: string;
  let testFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-mutations-'));
    testFile = path.join(tmpDir, 'test.md');
    mockFsPath = testFile;
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // ── edit-cell ──

  describe('edit-cell', () => {
    it(
      'escapes unescaped pipes in user content',
      {
        meta: {
          harm: 'data-loss',
          catches: "A | typed into a table's cell moves the cells after it.",
        },
      },
      async () => {
        fs.writeFileSync(testFile, '| A | B |\n|---|---|\n| 1 | 2 |\n');
        const handler = await setupRoute();
        const reply = createReply();

        await handler(
          {
            accessMode: 'insider',
            params: { '*': 'any/test.md' },
            body: { action: 'edit-cell', line: 3, col: 0, content: 'X|Y' },
          },
          reply,
        );

        expect(reply.sentData).toHaveProperty('ok', true);
        const result = fs.readFileSync(testFile, 'utf8');
        const lines = result.split('\n');
        // Bare pipe should be escaped
        expect(lines[2]).toContain('X\\|Y');
        // Table structure should remain intact (3 pipes for 2 columns)
        expect(lines[2].match(/(?<!\\)\|/g)?.length).toBe(3);
      },
    );

    it(
      'edits a table inside a block quote by its data columns',
      {
        meta: {
          harm: 'data-loss',
          catches: 'Editing a cell of a quoted table changes another cell.',
        },
      },
      async () => {
        fs.writeFileSync(testFile, '> | A | B |\n> |---|---|\n> | 1 | 2 |\n');
        const handler = await setupRoute();
        const edit = async (line: number) => {
          const reply = createReply();
          await handler(
            {
              accessMode: 'insider',
              params: { '*': 'any/test.md' },
              body: { action: 'edit-cell', line, col: 0, content: 'z' },
            },
            reply,
          );
          return reply.statusCode;
        };

        expect(await edit(3)).toBe(200);
        expect(fs.readFileSync(testFile, 'utf8')).toBe(
          '> | A | B |\n> |---|---|\n> | z | 2 |\n',
        );
        expect(await edit(2)).toBe(400);
      },
    );
  });
});
