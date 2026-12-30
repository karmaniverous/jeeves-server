import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createReply, setupRoute } from './fileMutations.testHelpers.js';
import { toggleCheckbox } from './toggleCheckbox.js';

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

/** Write `content`, apply `body`, return the file. */
async function after(content: string, body: Record<string, unknown>) {
  fs.writeFileSync(testFile, content);
  const { status } = await mutate(body);
  expect(status).toBe(200);
  return fs.readFileSync(testFile, 'utf8');
}

describe('line endings are kept (#286)', () => {
  const CRLF = '# T\r\n\r\nA\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n';

  it(
    'edit-block',
    {
      meta: {
        harm: 'data-loss',
        catches: 'An edit changes the line breaks of the whole file.',
      },
    },
    async () => {
      expect(
        await after(CRLF, {
          action: 'edit-block',
          startLine: 3,
          endLine: 3,
          content: 'B\nC\n',
        }),
      ).toBe(
        '# T\r\n\r\nB\r\nC\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n',
      );
    },
  );
});

describe('checkbox indexes match the rendered checkboxes (#286)', () => {
  const DOC = [
    '# Tasks',
    '',
    '```md',
    '- [ ] example inside a fence',
    '```',
    '',
    '    - [ ] indented code',
    '',
    '<ul><li><input type="checkbox"> raw HTML, not a task</li></ul>',
    '',
    '- task-list-item-checkbox is just text',
    '',
    '- [ ] first real',
    '- [x] second real',
    '- [ ]',
    '',
  ].join('\n');

  it(
    'toggles the real checkbox, never the fenced example',
    {
      meta: {
        harm: 'data-loss',
        catches: 'Ticking a box changes another place in the file.',
      },
    },
    () => {
      const result = toggleCheckbox(DOC, 0, true)?.result;
      expect(result).toContain('- [ ] example inside a fence');
      expect(result).toContain('- [x] first real');
      expect(toggleCheckbox(DOC, 1, false)?.result).toContain(
        '- [ ] second real',
      );
      expect(toggleCheckbox(DOC, 2, true)).toBeNull();
    },
  );

  it(
    'takes the line it is given ticked or not',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'Boxes that could be ticked before are refused, because the line is compared with the state the box had when it was read.',
      },
    },
    () => {
      expect(toggleCheckbox('- [x] t\n', 0, false, '- [ ] t')?.result).toBe(
        '- [ ] t\n',
      );
      expect(toggleCheckbox('- [ ] t\n', 0, true, '- [x] t')?.result).toBe(
        '- [x] t\n',
      );
    },
  );
});
