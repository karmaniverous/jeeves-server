import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Every module specifier source text imports or re-exports at run time:
 * side-effect imports, either quote, import attributes, and dynamic
 * `import()` included. The `import()` pattern also counts a type-position
 * `typeof import('…')` or one in a comment; that only makes the check
 * stricter, never lets a run-time import through.
 */
const importsIn = (source: string): string[] =>
  [
    ...source.matchAll(
      /^(?:import|export)\s+(?:(?!type\b)[^;'"]*?from\s+)?['"]([^'"]+)['"]\s*(?:with\s*\{[^}]*\})?;/gms,
    ),
    ...source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/g),
  ].map((match) => match[1]);

/** {@link importsIn} a source file. */
const runtimeImports = (file: string): string[] =>
  importsIn(readFileSync(file, 'utf8'));

/** The modules a file reaches at run time, by its relative imports. */
const reach = (file: string, seen = new Map<string, string[]>()) => {
  if (seen.has(file)) return seen;
  const imports = runtimeImports(file);
  seen.set(file, imports);
  for (const spec of imports.filter((s) => s.startsWith('.')))
    reach(resolve(dirname(file), spec.replace(/\.js$/, '.ts')), seen);
  return seen;
};

describe("the Node check's script", () => {
  it('imports nothing but Node built-ins and its own modules, so it runs on an old Node', () => {
    const modules = reach(join(here, 'nodeCheckMain.ts'));
    const external = [...modules.values()]
      .flat()
      .filter((spec) => !spec.startsWith('.') && !spec.startsWith('node:'));
    expect(external).toEqual([]);
    expect(
      [...modules.keys()].map((file) => relative(here, file)).sort(),
    ).toEqual([
      join('..', '..', 'content', 'hooks', 'node-cloud.md'),
      join('..', '..', 'content', 'hooks', 'node-local.md'),
      'json.ts',
      'nodeCheckMain.ts',
      'nodeVersion.ts',
      'output.ts',
      'sessionStart.ts',
      'stdio.ts',
      'template.ts',
    ]);
  });

  it('holds for the launcher too, which starts it', () => {
    const modules = reach(join(here, 'launchMain.ts'));
    const external = [...modules.values()]
      .flat()
      .filter((spec) => !spec.startsWith('.') && !spec.startsWith('node:'));
    expect(external).toEqual([]);
    expect([...modules.keys()]).toContain(join(here, 'ownNode.ts'));
  });

  it('sees a run-time import, and passes over a type-only one', () => {
    const modules = reach(join(here, 'run.ts'));
    expect([...modules.values()].flat()).toContain('zod');
    expect(runtimeImports(join(here, 'sessionStart.ts'))).toEqual([]);
  });

  it('reads every form of run-time import, and no type-only one', () => {
    const source = [
      "import type { A } from 'types';",
      'export type { B } from "types";',
      'import "./double.js";',
      "import data from './data.json' with { type: 'json' };",
      "export * from './all.js';",
      'import {',
      '  c,',
      "} from './multi.js';",
      "const lazy = async () => await import('./lazy.js');",
    ].join('\n');
    expect(importsIn(source).sort()).toEqual([
      './all.js',
      './data.json',
      './double.js',
      './lazy.js',
      './multi.js',
    ]);
  });
});
