/**
 * GET /api/system-status: the health of every part of the Jeeves instance
 * (Decision 76, #325). An `admin` entry: it shows versions and internal
 * faults, which `/status` hides from everyone else (Decision 22).
 *
 * @packageDocumentation
 */

import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { checkSystem } from '../../services/systemStatus.js';

/** The `systemStatus` handler. */
export const systemStatusHandlers: HandlersFor<'systemStatus'> = {
  systemStatus: async () => ok(await checkSystem()),
};
