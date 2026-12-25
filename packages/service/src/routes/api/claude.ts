/**
 * The Claude plugin routes (spec 3.20 Designs 5 and 6, Decision 170): `claudeMarketplace` serves the current build's `marketplace.json` and `claudeArchive` the version-named zips it names (immutable, the previous build's for a day after a new one), both public and credential-free, 404 while no build is served and for any other name; `claudeDashboard` tells a browser session what is served, the last generation error (its message to admins only), the caller's own transcripts and, to admins only, the deprecated settings the config file still holds and why the file can't be loaded. Reads the build cache and the event log's index.
 *
 * @packageDocumentation
 */

import fs from 'node:fs/promises';

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

import { NotFound } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { requireSession } from '../../api/identityAccess.js';
import { isAdminIdentity } from '../../auth/admin.js';
import { configLoadError, getConfig } from '../../config/index.js';
import { claudePlugin } from '../../services/claude/claudePlugin.js';
import { transcriptFacts } from '../../services/claude/transcripts.js';

/** Why there is nothing to serve. */
const NO_PLUGIN = 'This instance serves no Claude plugin.';

/** A zip's name never changes its bytes: cache it for a year. */
const IMMUTABLE = 'public, max-age=31536000, immutable';

/** The plugin routes' handlers. */
export const claudeHandlers: HandlersFor<
  'claudeMarketplace' | 'claudeArchive' | 'claudeDashboard'
> = {
  claudeDashboard: (_input, request) => {
    const identity = requireSession(request.access?.identity);
    const isAdmin = isAdminIdentity(identity);
    const { claude, deprecatedSettings } = getConfig();
    const plugin = claudePlugin();
    const error = plugin?.lastError();
    const configError = configLoadError();
    return Promise.resolve(
      ok(
        {
          served: plugin?.served() ?? null,
          // The message can name the host's paths: an admin's to read.
          error: error
            ? {
                ...error,
                message: isAdmin ? error.message : null,
              }
            : null,
          transcripts: transcriptFacts(identity.email, claude?.transcriptRoot),
          ...(isAdmin && deprecatedSettings ? { deprecatedSettings } : {}),
          ...(isAdmin && configError ? { configError } : {}),
        },
        { 'cache-control': 'no-store' },
      ),
    );
  },
  claudeMarketplace: () => {
    const bytes = claudePlugin()?.marketplace();
    if (!bytes) throw new NotFound(NO_PLUGIN);
    // Re-read on every install or update check: the build may have changed.
    return Promise.resolve(
      ok(
        JSON.parse(
          bytes.toString('utf8'),
        ) as ServerResponse<'claudeMarketplace'>,
        {
          'cache-control': 'no-cache',
        },
      ),
    );
  },
  claudeArchive: async ({ params }) => {
    const file = claudePlugin()?.zipPath(params.file);
    if (!file) throw new NotFound(NO_PLUGIN);
    // Streamed: a zip may be large, and the route is public. Opened first, so
    // a build pruned since zipPath answers 404 rather than a broken stream;
    // any other failure is a server fault (500, logged).
    const handle = await fs.open(file).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        throw new NotFound(NO_PLUGIN);
      throw error;
    });
    let size: number;
    try {
      ({ size } = await handle.stat());
    } catch (error) {
      await handle.close();
      throw error;
    }
    return ok(handle.createReadStream(), {
      'content-length': String(size),
      'content-type': 'application/zip',
      'cache-control': IMMUTABLE,
      'content-disposition': `attachment; filename="${params.file}"`,
    });
  },
};
