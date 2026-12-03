#!/usr/bin/env node
/**
 * jeeves-server CLI entrypoint.
 *
 * Uses jeeves' `createServiceCli(descriptor, { catalog, apiKey })` for all
 * standard commands, `status`, `config` and `config apply` calling the
 * server through `SERVER_CATALOG` with the CLI's own key sources (see
 * `program.ts`). The `start` command uses `descriptor.startCommand` which
 * points to `start-server.ts` for direct in-process server launch.
 *
 * @packageDocumentation
 */

import { checkNodeVersion } from './checkNodeVersion.js';

checkNodeVersion();

import { createServerCli } from './program.js';

createServerCli().parse();
