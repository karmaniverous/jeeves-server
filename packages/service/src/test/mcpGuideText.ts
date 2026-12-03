/**
 * The MCP guide as the `guide` route serves it (its recipe evaluated at runtime), for tests that compare against it. Reads package files under the test global root (`vitest.config.ts`).
 *
 * @packageDocumentation
 */

import { composeContent } from '@karmaniverous/jeeves';
import { SERVER_GUIDE } from '@karmaniverous/jeeves-server-mcp';

/** The guide, evaluated at runtime from this package. */
export const mcpGuideText = (): Promise<string> =>
  composeContent(SERVER_GUIDE, { context: 'runtime', from: import.meta.url });
