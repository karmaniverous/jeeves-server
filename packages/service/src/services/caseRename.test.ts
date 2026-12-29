import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { renameViaTemp } from './caseRename.js';

describe('renameViaTemp', () => {
  let dir = '';

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it(
    'renames back when the second step fails',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A rename that fails halfway leaves the file under a hidden temporary name.',
      },
    },
    async () => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-case-'));
      fs.writeFileSync(path.join(dir, 'a.md'), 'a');
      const rename = fsp.rename.bind(fsp);
      vi.spyOn(fsp, 'rename').mockImplementation(async (from, to) => {
        if (path.basename(String(to)) === 'b.md') throw new Error('busy');
        return rename(from, to);
      });
      await expect(
        renameViaTemp(path.join(dir, 'a.md'), path.join(dir, 'b.md')),
      ).rejects.toThrow('busy');
      expect(fs.readdirSync(dir)).toEqual(['a.md']);
    },
  );
});
