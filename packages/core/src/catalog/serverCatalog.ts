/**
 * The jeeves-server endpoint catalog (`SERVER_CATALOG`): one Zod-described entry per machine-API route, from which the service's routes and validation, the OpenAPI document, the SDK client and any client's catalog-built tools are derived; plus the types inferred from it. Pure.
 *
 * @remarks
 * jeeves' three standard entries (`status` public; `config` and
 * `configApply` admin), then the content, file operation, sharing, utility, event, transcript, OAuth,
 * runner, system, session, MCP-key, grant, Claude plugin and jeeves-tools entries; `status`
 * also carries the Claude plugin's `claude` object. Entry names are the SDK method, the OpenAPI
 * `operationId` and the base of a catalog-built tool's name (a client's
 * prefix plus the name in snake_case). Browser
 * routes (the SPA, sign-in, `/oauth/callback`, `/go/:slug`) are not in it.
 *
 * @packageDocumentation
 */

import {
  type CatalogInput,
  type ClientResponse,
  defineCatalog,
  standardEntries,
} from '@karmaniverous/jeeves/catalog';
import { z } from 'zod';

import { CLAUDE_ENTRIES, claudeStatusSchema } from './claudeEntries.js';
import { CONTENT_ENTRIES } from './contentEntries.js';
import { EVENT_ENTRIES } from './eventEntries.js';
import { FILE_OPERATION_ENTRIES } from './fileOperationEntries.js';
import { GRANT_ENTRIES } from './grantEntries.js';
import { MCP_KEY_ENTRIES } from './mcpKeyEntries.js';
import { OAUTH_ENTRIES } from './oauthEntries.js';
import { READING_ENTRIES } from './readingEntries.js';
import { INSIDER_ONLY } from './route.js';
import { RUNNER_ENTRIES } from './runnerEntries.js';
import { SESSION_ENTRIES } from './sessionEntries.js';
import { SHARING_ENTRIES } from './sharingEntries.js';
import { serverHealthSchema } from './statusSchemas.js';
import { SYSTEM_ENTRIES } from './systemEntries.js';
import { TOOLS_ENTRIES } from './toolsEntries.js';
import { TRANSCRIPT_ENTRIES } from './transcriptEntries.js';
import { UTILITY_ENTRIES } from './utilityEntries.js';

const [statusEntry, configEntry, configApplyEntry] = standardEntries('server', {
  auth: { config: INSIDER_ONLY },
  healthSchema: serverHealthSchema,
});

/** The jeeves-server endpoint catalog. */
export const SERVER_CATALOG = defineCatalog([
  // `status` also carries the Claude plugin's versions (spec 3.20 Design 5).
  {
    ...statusEntry,
    /** jeeves' standard status, with the Claude plugin's versions added. */
    response: statusEntry.response.extend({
      /**
       * What the instance serves to Claude Code. Absent while it has no good
       * plugin build.
       */
      claude: claudeStatusSchema.optional(),
    }),
  },
  configEntry,
  {
    ...configApplyEntry,
    /** jeeves' standard reply, naming what waits for a restart. */
    response: configApplyEntry.response.extend({
      /**
       * The settings whose value now differs from the one the server
       * started with, and which it reads only at start. Left out when there
       * are none: everything else is in effect.
       */
      restartRequired: z
        .array(z.string())
        .optional()
        .describe(
          'The changed settings that take effect only after a restart, as dotted paths in the config file (such as port): those the server reads only at start and whose value differs from the one it started with. Left out when there are none; everything else is in effect.',
        ),
    }),
  },
  ...UTILITY_ENTRIES,
  ...CONTENT_ENTRIES,
  ...READING_ENTRIES,
  ...FILE_OPERATION_ENTRIES,
  ...SHARING_ENTRIES,
  ...EVENT_ENTRIES,
  ...TRANSCRIPT_ENTRIES,
  ...OAUTH_ENTRIES,
  ...RUNNER_ENTRIES,
  ...SYSTEM_ENTRIES,
  ...SESSION_ENTRIES,
  ...MCP_KEY_ENTRIES,
  ...GRANT_ENTRIES,
  ...CLAUDE_ENTRIES,
  ...TOOLS_ENTRIES,
]);

/** The server endpoint catalog's type. */
export type ServerCatalog = typeof SERVER_CATALOG;

/** Name of a server catalog entry. */
export type ServerEntryName = ServerCatalog['entries'][number]['name'];

/** The catalog entry named `N`. */
export type ServerEntry<N extends ServerEntryName> = Extract<
  ServerCatalog['entries'][number],
  {
    /** The name that picks one entry out of the catalog's union. */
    name: N;
  }
>;

/** Request input of entry `N` (params, query and body fields, flat). */
export type ServerInput<N extends ServerEntryName> = CatalogInput<
  ServerEntry<N>
>;

/** Successful response body of entry `N`. */
export type ServerResponse<N extends ServerEntryName> = ClientResponse<
  ServerEntry<N>
>;

/** The server's `health` block in `GET /status`. */
export type ServerHealth = z.output<typeof serverHealthSchema>;
