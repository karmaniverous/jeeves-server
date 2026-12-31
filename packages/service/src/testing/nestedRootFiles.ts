/**
 * Roots that lie inside each other: who may see what in them, and their files, with the links between them, written to a folder. Test support.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

/** The people, by what their entry in the config says. */
export const PEOPLE = {
  admin: {},
  reader: { allow: ['/content/**'] },
  developer: { allow: ['/content/**', '/dev/**', '/scripts/**'] },
  /** Scoped by the address under the outer root. */
  outerReader: { allow: ['/jeeves/content/**'] },
  /** Two roots, but one folder in them, denied by the other address. */
  deniedReader: {
    scopes: {
      allow: ['/content/**', '/scripts/**'],
      deny: ['/jeeves/content/private/**'],
    },
  },
  /** May read a folder that is denied from writing by its other address. */
  keptReader: {
    allow: ['/content/**', '/scripts/**'],
    deny: [{ path: '/jeeves/content/private/**', level: 'write' }],
  },
} as const;
/** One of them. */
export type Person = keyof typeof PEOPLE;

/**
 * Write the files, and the links where the platform makes them without rights of its own (not on Windows).
 *
 * @param folder - The folder that holds the outer roots.
 */
export function writeNestedRoots(folder: string): void {
  const files = {
    'openclaw/agent.md': '# Agent',
    'jeeves/config/secret.json': '{}',
    'jeeves/content/a.md': '# A',
    'jeeves/content/private/p.md': '# P',
    'jeeves/dev/d.md': '# D',
    'jeeves/scripts/s.md': '# S',
  };
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(folder, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  if (process.platform === 'win32') return;
  const links = {
    'jeeves/dev/link.md': 'jeeves/content/a.md',
    'jeeves/scripts/link.md': 'jeeves/content/private/p.md',
    'jeeves/scripts/docs': 'jeeves/content',
  };
  for (const [link, target] of Object.entries(links))
    fs.symlinkSync(path.join(folder, target), path.join(folder, link));
}
