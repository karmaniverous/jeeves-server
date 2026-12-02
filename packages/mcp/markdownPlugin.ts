/**
 * Rollup and Vite plugin that turns a `.md` import into a module whose default export is the file's text, so Markdown content ships inlined in the bundle (no file reads at run time; the package stays browser-safe). Mirrors `rollup-plugin-md.ts` in `@karmaniverous/jeeves`. Reads the file it transforms.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';

/** The plugin's hooks: a name and a `transform`, which Rollup and Vite both accept. */
export interface MarkdownPlugin {
  name: string;
  transform: (
    code: string,
    id: string,
  ) => { code: string; map: { mappings: '' } } | null;
}

/**
 * The plugin.
 *
 * @returns A plugin for `plugins` in a Rollup or Vitest config.
 */
export function markdownPlugin(): MarkdownPlugin {
  return {
    name: 'markdown-string',
    transform(_code, id) {
      const file = id.split('?')[0];
      if (!file.endsWith('.md')) return null;
      return {
        code: `export default ${JSON.stringify(readFileSync(file, 'utf8'))};\n`,
        map: { mappings: '' },
      };
    },
  };
}
