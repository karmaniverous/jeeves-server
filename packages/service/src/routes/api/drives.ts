/**
 * Drive listing API route.
 *
 * Handles: GET /api/drives
 *
 * Everyone sees the roots their scopes name, without those they find as a
 * folder of another root.
 */

import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { listedRoots } from '../../auth/listedRoots.js';
import { getConfig } from '../../config/index.js';
import { getRoots } from '../../util/platform.js';
import { levelFieldOf } from './accessLevels.js';

/** `drives`: the roots the caller is shown. */
export const drivesHandlers: HandlersFor<'drives'> = {
  drives: (_input, request) => {
    const roots = getRoots(getConfig().roots);
    const levelField = levelFieldOf(request, roots);
    return Promise.resolve(
      ok(
        listedRoots(roots, request.scopes ?? []).map((r) => ({
          letter: r.id,
          label: r.label,
          ...levelField(r.id),
        })),
      ),
    );
  },
};
