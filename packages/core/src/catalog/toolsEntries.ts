/**
 * jeeves-tools and `jeeves-admin` in the server catalog (spec 3.22 Designs 4 and 6): `toolsDownload`, the one route that serves both files to a caller whose scopes allow `/jeeves-tools`; what `GET /status` says of them; and what the Connect page's reply adds for such a caller. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { access, INSIDER_OR_BEARER, route } from './route.js';

/** The `admin` part of the `claude` object of `GET /status`. */
export const adminStatusSchema = z.object({
  /** Always `jeeves-admin`. */
  name: z.string(),
  /** `<jeeves-tools version>+<hash 8>`. */
  version: z.string(),
  /** The jeeves-tools it carries. */
  tools: z.object({
    /** Its version. */
    version: z.string(),
    /** The version of its operator policies, when its package says one. */
    policyVersion: z
      .int()
      .nonnegative()
      .optional()
      .describe(
        'The version of the operator policies this jeeves-tools needs: when it goes up, a fleet administrator runs fleet init first. Left out when its package.json has none.',
      ),
  }),
});

/** The `admin` part of the `claudeDashboard` reply. */
export const adminDashboardSchema = z.object({
  /** What is offered now, or null (an admin is then told why). */
  served: adminStatusSchema
    .extend({
      /** The plugin's zip, for the person's own claude.ai upload. */
      pluginUrl: z.string(),
      /** The npm package file. */
      toolsUrl: z.string(),
    })
    .nullable()
    .describe(
      'The plugin and the jeeves-tools offered now, with the addresses of both files (they need a credential, or a link from downloadLink), or null while there is an error and nothing is offered.',
    ),
  /** Why the last build failed, or why nothing is offered (admins only). */
  error: z
    .object({
      /** A generator code, `TOOLS_ROOT`, `PACKAGE_TOO_OLD`, `NO_INPUTS` or `WRITE_FAILED`. */
      code: z.string(),
      /** What went wrong, for the operator. */
      message: z.string(),
      /** When (ISO). */
      at: z.string(),
    })
    .optional()
    .describe(
      'Why the last build failed (the last good one stays offered) or why nothing is offered. Only for an admin, and only when there is an error.',
    ),
});

/** The jeeves-tools entries. */
export const TOOLS_ENTRIES = [
  {
    ...route('toolsDownload', 'GET', '/jeeves-tools/:file'),
    /** Which file. */
    params: z.object({
      /**
       * A name without a version gives the file served now. A versioned one
       * gives that version, or 404 once it is no longer served.
       */
      file: z
        .string()
        .describe(
          'jeeves-tools.tgz or jeeves-admin.zip for the file served now, or jeeves-tools-<version>.tgz or jeeves-admin-<version>.zip for one version.',
        ),
    }),
    /** The file's bytes. */
    response: z.instanceof(Uint8Array),
    /** What the catalog declares; the reply says zip or gzip. */
    contentType: 'application/octet-stream',
    ...access(INSIDER_OR_BEARER, 'read'),
  },
] as const;
