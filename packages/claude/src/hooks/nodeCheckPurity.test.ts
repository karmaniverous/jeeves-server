import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Every module specifier a source file imports or re-exports at run time:
 * side-effect imports, either quote, import attributes, and dynamic
 * `import()` included.
 */
const runtimeImports = (file: string): string[] => {
  const source = readFileSync(file, 'utf8');
  return [
    ...source.matchAll(
      /^(?:import|export)\s+(?:(?!type\b)[^;'"]*?from\s+)?['"]([^'"]+)['"]\s*(?:with\s*\{[^}]*\})?;/gms,
    ),
    ...source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/g),
  ].map((match) => match[1]);
};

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
      [...modules.keys()].map((file) => file.slice(here.length + 1)).sort(),
    ).toEqual([
      'json.ts',
      'nodeCheckMain.ts',
      'nodeVersion.ts',
      'output.ts',
      'sessionStart.ts',
      'stdio.ts',
    ]);
  });

  it('sees a run-time import, and passes over a type-only one', () => {
    const modules = reach(join(here, 'run.ts'));
    expect([...modules.values()].flat()).toContain('zod');
    expect(runtimeImports(join(here, 'sessionStart.ts'))).toEqual([]);
  });
});
