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

  // ── edit-block ──

  describe('edit-block', () => {
    it(
      'replaces a multi-line range',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'An edit replaces other lines than the ones that were marked.',
        },
      },
      async () => {
        fs.writeFileSync(testFile, 'Line 1\nLine 2\nLine 3\nLine 4\n');
        const handler = await setupRoute();
        const reply = createReply();

        await handler(
          {
            accessMode: 'insider',
            params: { '*': 'any/test.md' },
            body: {
              action: 'edit-block',
              startLine: 2,
              endLine: 3,
              content: 'New A\nNew B\n',
            },
          },
          reply,
        );

        expect(reply.sentData).toHaveProperty('ok', true);
        const result = fs.readFileSync(testFile, 'utf8');
        const lines = result.split('\n');
        expect(lines[0]).toBe('Line 1');
        expect(lines[1]).toBe('New A');
        expect(lines[2]).toBe('New B');
        expect(lines[3]).toBe('Line 4');
      },
    );
  });

  // ── insert-block ──

  describe('insert-block', () => {
    it(
      'keeps every line that was there',
      {
        meta: {
          harm: 'data-loss',
          catches: 'Inserting a block overwrites the line after it.',
        },
      },
      async () => {
        fs.writeFileSync(testFile, 'Line 1\nLine 2\nLine 3\n');
        const handler = await setupRoute();
        const reply = createReply();

        await handler(
          {
            accessMode: 'insider',
            params: { '*': 'any/test.md' },
            body: {
              action: 'insert-block',
              atLine: 1,
              position: 'after',
              content: 'New',
            },
          },
          reply,
        );

        expect(reply.sentData).toHaveProperty('ok', true);
        const lines = fs.readFileSync(testFile, 'utf8').split('\n');
        expect(lines.filter(Boolean)).toEqual([
          'Line 1',
          'New',
          'Line 2',
          'Line 3',
        ]);
      },
    );
  });

  // ── delete-block ──

  describe('delete-block', () => {
    it(
      'deletes a range of lines',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'Deleting a block removes other lines than the ones that were marked.',
        },
      },
      async () => {
        fs.writeFileSync(testFile, 'Line 1\nLine 2\nLine 3\nLine 4\n');
        const handler = await setupRoute();
        const reply = createReply();

        await handler(
          {
            accessMode: 'insider',
            params: { '*': 'any/test.md' },
            body: { action: 'delete-block', startLine: 2, endLine: 3 },
          },
          reply,
        );

        expect(reply.sentData).toHaveProperty('ok', true);
        const result = fs.readFileSync(testFile, 'utf8');
        const lines = result.split('\n').filter(Boolean);
        expect(lines).toEqual(['Line 1', 'Line 4']);
      },
    );
  });
});
