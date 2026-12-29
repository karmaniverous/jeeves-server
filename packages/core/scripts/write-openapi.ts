/**
 * Writes jeeves-server-core's `openapi.json` from `SERVER_CATALOG`. The build runs it first (`npm run openapi`), so the file that ships is always the catalog's; release-it runs it after each version bump.
 *
 * @packageDocumentation
 */

import { writeOpenApiDocument } from '@karmaniverous/jeeves/openapi';

import { SERVER_CATALOG } from '../src/catalog/serverCatalog.js';
import { OPENAPI_FILE, openApiInfo, openApiOptions } from './openapiInfo.js';

writeOpenApiDocument(
  SERVER_CATALOG,
  openApiInfo(),
  OPENAPI_FILE,
  openApiOptions(),
);
console.log(`Wrote ${OPENAPI_FILE}`);
