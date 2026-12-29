import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { scopeListOf } from '../auth/scopeAccess.js';
import { normalizeScopes } from '../config/resolveScopes.js';
import {
  documentExportKey,
  type DocumentExportKeyOptions,
} from './exportCacheKey.js';
import { contentHashOf } from './markdownDocument.js';

let dir: string;
let docPath: string;
let imagePath: string;

const SOURCE = '# Doc\n\n![chart](img/chart.png)\n';

const doc = (source = SOURCE) => ({
  source,
  contentHash: contentHashOf(source),
});

const keyOf = (
  options: Partial<DocumentExportKeyOptions> = {},
  format = 'pdf',
  source = SOURCE,
  fsPath = docPath,
) => documentExportKey(fsPath, doc(source), format, { roots: [], ...options });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'export-key-'));
  docPath = path.join(dir, 'doc.md');
  imagePath = path.join(dir, 'img', 'chart.png');
  fs.mkdirSync(path.dirname(imagePath));
  fs.writeFileSync(docPath, SOURCE);
  fs.writeFileSync(imagePath, 'png-1');
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('documentExportKey', () => {
  it(
    'changes with the scopes of the caller, who sees only the images they allow',
    {
      meta: {
        harm: 'access',
        catches:
          'A PDF made for one person is given to another, with pictures that they may not see.',
      },
    },
    () => {
      const scoped = (allow: string) =>
        keyOf({ scopes: scopeListOf(normalizeScopes([allow])) });
      expect(keyOf({ scopes: [] })).toBe(keyOf());
      expect(scoped('/r/a/**')).toBe(scoped('/r/a/**'));
      expect(
        new Set([keyOf(), scoped('/r/a/**'), scoped('/r/b/**')]).size,
      ).toBe(3);
    },
  );
});
