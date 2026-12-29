/**
 * Writes `guides/api-reference.md` from `SERVER_CATALOG`. The build runs it first (`npm run api-reference`), so the guide that ships always follows the catalog and `ROUTE_ACCESS`.
 *
 * @packageDocumentation
 */

import { writeFileSync } from 'node:fs';

import { API_REFERENCE_FILE, renderApiReference } from './apiReference.js';

writeFileSync(API_REFERENCE_FILE, renderApiReference());
console.log(`Wrote ${API_REFERENCE_FILE}`);
