import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { readToolsFiles } from './files.js';
import { text } from './generate/tree.js';

describe('readToolsFiles', () => {
  it(
    "reads what npm publishes, not a checkout's private files",
    {
      meta: {
        harm: 'secrets',
        catches:
          "A checkout's private files, such as .env.local, are packed into the plugin that users download.",
      },
    },
    async () => {
      const root = await mkdtemp(join(tmpdir(), 'jeeves-tools-'));
      try {
        const write = async (path: string): Promise<void> => {
          await mkdir(join(root, path, '..'), { recursive: true });
          await writeFile(join(root, path), path);
        };
        const own = [
          'LICENSE',
          'README.md',
          'dist/cli/index.js',
          'dist/skills/a/.hidden',
          'package.json',
        ];
        await Promise.all(
          [
            ...own,
            'node_modules/zod/package.json',
            '.env.local',
            '.git/config',
            'e2e-config.local.json',
            'package.json.bak',
            'src/index.ts',
          ].map(write),
        );
        const files = await readToolsFiles(root);
        expect(Object.keys(files).sort()).toEqual(own);
        expect(text(files['dist/cli/index.js'])).toBe('dist/cli/index.js');
      } finally {
        await rm(root, { recursive: true });
      }
    },
  );
});
