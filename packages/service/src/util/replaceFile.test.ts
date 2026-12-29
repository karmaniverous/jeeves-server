import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { replaceFile } from './replaceFile.js';

let dir: string;
let file: string;

beforeEach(() => {
  dir = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'replace-file-')),
  );
  file = path.join(dir, 'a.md');
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** An error as the file system throws it. */
const fsError = (code: string) => Object.assign(new Error(code), { code });

const names = () => fs.readdirSync(dir).sort();

describe('replaceFile', () => {
  it(
    'gives up once the retries are used, with the old content and no temporary file',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'On Windows, a write to a file that is open elsewhere destroys it.',
      },
    },
    async () => {
      fs.writeFileSync(file, 'old');
      const rename = vi
        .spyOn(fsp, 'rename')
        .mockRejectedValue(fsError('EBUSY'));
      await expect(replaceFile(file, 'new', [0, 0])).rejects.toMatchObject({
        code: 'EBUSY',
      });
      expect(rename).toHaveBeenCalledTimes(3);
      expect(fs.readFileSync(file, 'utf8')).toBe('old');
      expect(names()).toEqual(['a.md']);
    },
  );
});
