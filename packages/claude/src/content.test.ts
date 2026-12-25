import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { readTree } from './files.js';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES } from './generate/archive.js';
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

const skillNames = [
  ...new Set(
    Object.keys(skills)
      .filter((path) => path.startsWith('skills/'))
      .map((path) => path.split('/')[1]),
  ),
];

describe('shipped text', () => {
  it('names MCP tools bare, never with a prefix (Decision 14)', () => {
    // A hook's matcher selects tools by their full names; it isn't text.
    const prefixed = Object.entries(shippedText)
      .filter(([, content]) =>
        content.replaceAll(/"matcher": "[^"]*"/g, '').includes('mcp__'),
      )
      .map(([path]) => path);
    expect(prefixed).toEqual([]);
  });

  it('names every skill jeeves-* (Decision 18)', () => {
    expect(skillNames.filter((name) => !name.startsWith('jeeves-'))).toEqual(
      [],
    );
  });

  it("names each of this package's skills as its folder, with a description", () => {
    const own = Object.entries(sampleInputs.packageFiles).filter(([path]) =>
      /^skills\/[^/]+\/SKILL\.md$/.test(path),
    );
    expect(own).not.toEqual([]);
    for (const [path, bytes] of own) {
      const meta = frontmatter(text(bytes));
      expect(meta.name).toBe(path.split('/')[1]);
      expect(meta.description.length).toBeGreaterThan(40);
    }
  });

  it('lists the jeeves-* skills it names but does not ship (Decision 64)', () => {
    const named = new Set(
      Object.values(shippedText)
        .flatMap((content) => [
          ...content.matchAll(/`(jeeves-[a-z0-9-]+)` skill/g),
          ...content.matchAll(/skill `(jeeves-[a-z0-9-]+)`/g),
          ...content.matchAll(/jeeves-skills:(jeeves-[a-z0-9-]+)/g),
        ])
        .map((match) => match[1]),
    );
    const missing = [...named].filter((name) => !skillNames.includes(name));
    // The general skills point at these for other contexts; none belongs in
    // the Claude plugin. jeeves-cli is jeeves' OpenClaw skill; jeeves-github
    // and jeeves-scripts ship with jeeves-scripts-core, for its runnables.
    expect(missing.sort()).toEqual([
      'jeeves-cli',
      'jeeves-github',
      'jeeves-scripts',
    ]);
  });

  it('keeps the researcher read-only by disallowedTools, with no tools list', () => {
    const meta = frontmatter(shippedText['plugin/agents/researcher.md'] ?? '');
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
  });
});

describe("claude.ai's upload limits", () => {
  it('leave a wide margin with the released general skills', () => {
    for (const [tree, zip] of [
      [plugin, result.plugin.zip],
      [skills, result.skills.zip],
    ] as const) {
      expect(Object.keys(tree).length).toBeLessThan(MAX_UPLOAD_FILES / 10);
      expect(zip.length).toBeLessThan(MAX_UPLOAD_BYTES / 100);
    }
  });
});
