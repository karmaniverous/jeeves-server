/**
 * The server's diagram hash key: 32 random bytes that make PlantUML diagram hashes unguessable, kept in the diagram cache folder (`hash-key`) so hashes survive a restart. Read, or created, when the diagram cache is initialised; a per-process key until then. Reads and writes one file, in place and not through the write path (`util/replaceFile.ts`): the key is created exclusively so that of two processes starting at once one wins and the other reads its key, which a rename over the file would undo; a file cut short is not a key and is replaced.
 *
 * @remarks
 * An embedded PlantUML diagram is served by its hash on the public diagram
 * route and renders under the policy it was registered with. Were the hash
 * computable from the source, an MCP key could plant a document, wait for
 * a person to view it (registering the unrestricted render) and fetch that
 * render by the hash it computed. Keyed, the hash is learned only from a
 * render made for its policy, or by someone whose scopes hold the cache
 * folder and so may read the key (Decision 214).
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Key length in bytes. */
const KEY_BYTES = 32;

let key: Buffer = crypto.randomBytes(KEY_BYTES);

/** The stored key, or null when it is missing or not a key. */
function readKey(file: string): Buffer | null {
  try {
    const stored = fs.readFileSync(file);
    return stored.length === KEY_BYTES ? stored : null;
  } catch {
    return null;
  }
}

/**
 * Use the key stored in `dir`, creating it when it is missing and
 * replacing it when it is not a key. Two processes starting together on one
 * folder end with the same key: a new key is written only if no file is
 * there (`wx`), and the one that finds a file reads it.
 *
 * @param dir - The diagram cache folder.
 */
export function loadDiagramHashKey(dir: string): void {
  const file = path.join(dir, 'hash-key');
  const stored = readKey(file);
  if (stored) {
    key = stored;
    return;
  }
  const fresh = crypto.randomBytes(KEY_BYTES);
  // A file that is there but not a key is replaced; otherwise only created.
  const flag = fs.existsSync(file) ? 'w' : 'wx';
  try {
    fs.writeFileSync(file, fresh, { mode: 0o600, flag });
    key = fresh;
  } catch (err) {
    const winner =
      (err as NodeJS.ErrnoException).code === 'EEXIST' && readKey(file);
    if (winner) {
      key = winner;
      return;
    }
    // Kept in memory: hashes then change at the next restart.
    console.error('[diagramHashKey] write failed:', (err as Error).message);
    key = fresh;
  }
}

/**
 * The current key.
 *
 * @returns The key bytes.
 */
export const diagramHashKey = (): Buffer => key;
