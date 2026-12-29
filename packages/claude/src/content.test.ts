import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { readTree } from './files.js';
import { generate } from './generate/generate.js';
import { type FileTree, text } from './generate/tree.js';
import { sampleInputs } from './test/sample.js';

const require = createRequire(import.meta.url);
const jeevesRoot = dirname(
  require.resolve('@karmaniverous/jeeves/package.json'),
);

// The released `@karmaniverous/jeeves`' general skills, as a host has them.
const result = generate({
  ...sampleInputs,
  generalSkills: await readTree(join(jeevesRoot, 'skills', 'general')),
});
const plugin: FileTree = unzipSync(result.plugin.zip);
const skills: FileTree = unzipSync(result.skills.zip);

/** Every text file both plugins ship, by `<plugin>/<path>`. */
const shippedText = Object.fromEntries(
  [
    ...Object.entries(plugin).map(([path, b]) => [`plugin/${path}`, b]),
    ...Object.entries(skills).map(([path, b]) => [`skills/${path}`, b]),
  ]
    .filter(([path]) => /\.(md|json|sh)$/.test(path as string))
    .map(([path, bytes]) => [path, text(bytes as Uint8Array)]),
) as Record<string, string>;

/** The YAML front matter's simple `key: value` lines. */
const frontmatter = (markdown: string): Record<string, string> => {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(markdown)?.[1] ?? '';
  return Object.fromEntries(
    block
      .split('\n')
      .map((line) => /^([A-Za-z]+):\s*(.*)$/.exec(line))
      .filter((match) => match !== null)
      .map((match) => [match[1], match[2]]),
  );
};

describe('shipped text', () => {
  it(
    "names each of this package's skills as its folder, with a description",
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A skill whose header cannot be read is not loaded, and nobody is told.',
      },
    },
    () => {
      const own = Object.entries(sampleInputs.packageFiles).filter(([path]) =>
        /^skills\/[^/]+\/SKILL\.md$/.test(path),
      );
      expect(own).not.toEqual([]);
      for (const [path, bytes] of own) {
        const meta = frontmatter(text(bytes));
        expect(meta.name).toBe(path.split('/')[1]);
        expect(meta.description.length).toBeGreaterThan(40);
      }
    },
  );

  it(
    'keeps the researcher read-only by disallowedTools, with no tools list',
    {
      meta: {
        harm: 'access',
        catches:
          'The researcher, which reads documents that anyone may have written, can change files or run commands.',
      },
    },
    () => {
      const meta = frontmatter(
        shippedText['plugin/agents/researcher.md'] ?? '',
      );
      expect(meta).not.toHaveProperty('tools');
      expect(meta.disallowedTools.split(/,\s*/)).toEqual([
        'Write',
        'Edit',
        'NotebookEdit',
        'Bash',
        'PowerShell',
        'Monitor',
        'Grep',
        'Glob',
        'WebSearch',
        'WebFetch',
        'Agent',
        'ListMcpResourcesTool',
        'ReadMcpResourceTool',
      ]);
    },
  );
});
