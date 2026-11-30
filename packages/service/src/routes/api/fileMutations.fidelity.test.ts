/**
 * #286 and the block-edit conflict check: no mutation changes a byte
 * outside the lines it edits (CRLF, mixed endings and a missing final break
 * are kept), checkbox indexes count only rendered checkboxes, no mutation
 * creates a file, and `expected` turns a concurrent change into 409
 * `SERVER_CONFLICT` with nothing written.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMarkdown } from '../../services/markdown.js';
import { serverError } from '../../testing/testApp.js';
import { CONFLICT_MESSAGE, toggleCheckbox } from './fileMutationActions.js';
import { createReply, setupRoute } from './fileMutations.testHelpers.js';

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

  it('edit-block', async () => {
    expect(
      await after(CRLF, {
        action: 'edit-block',
        startLine: 3,
        endLine: 3,
        content: 'B\nC\n',
      }),
    ).toBe('# T\r\n\r\nB\r\nC\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n');
  });

  it('delete-block', async () => {
    expect(
      await after(CRLF, { action: 'delete-block', startLine: 3, endLine: 4 }),
    ).toBe('# T\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n');
  });

  it('insert-block', async () => {
    expect(
      await after(CRLF, {
        action: 'insert-block',
        atLine: 1,
        position: 'after',
        content: 'X\n',
      }),
    ).toBe(
      '# T\r\n\r\nX\r\n\r\nA\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n',
    );
  });

  it('edit-cell', async () => {
    expect(
      await after(CRLF, { action: 'edit-cell', line: 7, col: 1, content: 'z' }),
    ).toBe('# T\r\n\r\nA\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | z |\r\n');
  });

  it('toggle-checkbox', async () => {
    expect(
      await after('- [ ] a\r\n- [ ] b\r\n', {
        action: 'toggle-checkbox',
        index: 1,
        checked: true,
      }),
    ).toBe('- [ ] a\r\n- [x] b\r\n');
  });

  it('a mixed file changes only the edited line', async () => {
    expect(
      await after('a\r\nb\nc\r\n', {
        action: 'edit-block',
        startLine: 2,
        endLine: 2,
        content: 'B',
      }),
    ).toBe('a\r\nB\nc\r\n');
  });

  it('a file without a final break stays without one', async () => {
    expect(
      await after('a\r\nb', {
        action: 'edit-block',
        startLine: 2,
        endLine: 2,
        content: 'B\n',
      }),
    ).toBe('a\r\nB');
    expect(
      await after('a\r\nb', {
        action: 'insert-block',
        atLine: 2,
        position: 'after',
        content: 'c',
        context: 'table-row',
      }),
    ).toBe('a\r\nb\r\nc');
    expect(
      await after('a\r\nb', {
        action: 'delete-block',
        startLine: 2,
        endLine: 2,
      }),
    ).toBe('a');
  });

  it('an LF file is written as before', async () => {
    expect(
      await after('a\nb\nc\n', {
        action: 'edit-block',
        startLine: 2,
        endLine: 2,
        content: 'B\nB2\n',
      }),
    ).toBe('a\nB\nB2\nc\n');
  });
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

  it('counts only checkboxes the renderer numbers', () => {
    const { html } = parseMarkdown(DOC);
    const rendered = html.match(/data-checkbox-index="\d+"/g) ?? [];
    const toggled = toggleCheckbox(DOC, 0, true);
    expect(toggled?.total).toBe(rendered.length);
    expect(toggled?.total).toBe(2);
  });

  it('toggles the real checkbox, never the fenced example', () => {
    const result = toggleCheckbox(DOC, 0, true)?.result;
    expect(result).toContain('- [ ] example inside a fence');
    expect(result).toContain('- [x] first real');
    expect(toggleCheckbox(DOC, 1, false)?.result).toContain(
      '- [ ] second real',
    );
    expect(toggleCheckbox(DOC, 2, true)).toBeNull();
  });

  it('counts lines after front matter', () => {
    const doc = '---\ntitle: x\n---\n- [ ] a\n';
    expect(toggleCheckbox(doc, 0, true)?.result).toBe(
      '---\ntitle: x\n---\n- [x] a\n',
    );
  });

  it('finds checkboxes in block quotes and with ) markers', () => {
    expect(toggleCheckbox('> - [ ] q\n', 0, true)?.result).toBe('> - [x] q\n');
    expect(toggleCheckbox('1) [ ] o\n', 0, true)?.result).toBe('1) [x] o\n');
  });
});

describe('no mutation creates a file (#286)', () => {
  it('insert-block on a missing file is 404', async () => {
    const res = await mutate({
      action: 'insert-block',
      atLine: 1,
      position: 'before',
      content: 'x',
    });
    expect(res.status).toBe(404);
    expect(fs.existsSync(testFile)).toBe(false);
  });

  it('insert-block checks atLine on an empty file too', async () => {
    fs.writeFileSync(testFile, '');
    const res = await mutate({
      action: 'insert-block',
      atLine: 3,
      position: 'before',
      content: 'x',
    });
    expect(res.status).toBe(400);
    expect(fs.readFileSync(testFile, 'utf8')).toBe('');
  });
});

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
