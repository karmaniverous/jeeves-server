/**
 * `applyMutation` checks each action's own fields before it reads the file:
 * a body that misses one (or sends it with the wrong type) is
 * `SERVER_INVALID_REQUEST` naming what the action needs, and the file is
 * left as it was. The catalog's schema refuses these bodies on the wire;
 * this is the check behind it.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { applyMutation, type MutationBody } from './fileMutationActions.js';

const ORIGINAL = '# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [ ] task\n';

let dir = '';
let file = '';

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-mutation-fields-'));
  file = path.join(dir, 'doc.md');
  fs.writeFileSync(file, ORIGINAL);
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('applyMutation field checks', () => {
  it.each([
    [
      { action: 'edit-block', startLine: 1, content: 'x' },
      'edit-block requires startLine, endLine, and content',
    ],
    [
      { action: 'edit-block', startLine: 1, endLine: 1, content: 7 },
      'edit-block requires startLine, endLine, and content',
    ],
    [
      { action: 'delete-block', startLine: '1', endLine: 1 },
      'delete-block requires startLine and endLine',
    ],
    [
      { action: 'edit-cell', line: 5, content: 'x' },
      'edit-cell requires line, col, and content',
    ],
    [
      { action: 'toggle-checkbox', index: 0, checked: 'true' },
      'toggle-checkbox requires index (number) and checked (boolean)',
    ],
    [
      { action: 'toggle-checkbox', checked: true },
      'toggle-checkbox requires index (number) and checked (boolean)',
    ],
  ])('refuses %o, leaving the file unchanged', async (body, message) => {
    await expect(
      applyMutation(file, body as unknown as MutationBody),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'SERVER_INVALID_REQUEST',
      message,
    });
    expect(fs.readFileSync(file, 'utf8')).toBe(ORIGINAL);
  });

  it('checks the fields before the file: a missing file still answers 400', async () => {
    await expect(
      applyMutation(path.join(dir, 'missing.md'), {
        action: 'delete-block',
        startLine: 1,
      } as unknown as MutationBody),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(fs.existsSync(path.join(dir, 'missing.md'))).toBe(false);
  });
});
