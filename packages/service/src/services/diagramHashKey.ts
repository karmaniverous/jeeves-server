/**
 * The server's diagram hash key: 32 random bytes that make PlantUML diagram hashes unguessable, kept in the diagram cache folder (`hash-key`, which the MCP fence protects) so hashes survive a restart. Read, or created, when the diagram cache is initialised; a per-process key until then. Reads and writes one file.
 *
 * @remarks
 * An embedded PlantUML diagram is served by its hash on the public diagram
 * route and renders under the policy it was registered with. Were the hash
 * computable from the source, an MCP key could plant a document, wait for
 * a person to view it (registering the unrestricted render) and fetch that
 * render by the hash it computed. Keyed, the hash is learned only from a
 * render made for its policy.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Key length in bytes. */
const KEY_BYTES = 32;

let key = crypto.randomBytes(KEY_BYTES);

/**
 * Use the key stored in `dir`, creating it when it is missing or invalid.
 *
 * @param dir - The diagram cache folder.
 */
export function loadDiagramHashKey(dir: string): void {
  const file = path.join(dir, 'hash-key');
  try {
    const stored = fs.readFileSync(file);
    if (stored.length === KEY_BYTES) {
      key = stored;
      return;
    }
  } catch {
    // Missing: created below.
  }
  const fresh = crypto.randomBytes(KEY_BYTES);
  try {
    fs.writeFileSync(file, fresh, { mode: 0o600 });
  } catch (err) {
    // Kept in memory: hashes then change at the next restart.
    console.error('[diagramHashKey] write failed:', (err as Error).message);
  }
  key = fresh;
}

/**
 * The current key.
 *
 * @returns The key bytes.
 */
export const diagramHashKey = (): Buffer => key;
