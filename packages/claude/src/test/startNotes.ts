/**
 * What the `jeeves-admin` start hook should say, for its tests. Test support only.
 *
 * @packageDocumentation
 */

import { ADMIN_TEMPLATES as T } from '../admin/text.js';
import { ADMIN } from './adminPlugin.js';
import { filled } from './filled.js';

/** The jeeves-tools version the plugin carries. */
export const VERSION = ADMIN.tools.version;

/** All the hook says: these notes, then the one it always ends with. */
export const said = (...notes: string[]): string =>
  [...notes, filled(T.asked)].join('\n\n');
/** That the plugin's version is ready. */
export const READY = filled(T.ready, { version: VERSION });

/** Which copy a shell runs, of this version. */
export const copyThere = (bin: string, version: string): string =>
  filled(T.copyThere, {
    path: `${bin}/jeeves-tools`,
    found: `version ${version}`,
  });
