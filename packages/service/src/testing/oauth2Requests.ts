/**
 * Request bodies for the authorization server's tests (spec 3.19 §5.1, §6.4): a code exchange's form fields, with changes. Test-only.
 *
 * @packageDocumentation
 */

import { TEST_CLIENT_ID } from './grantWire.js';
import { MCP_RESOURCE, REDIRECT_URI } from './oauth2Client.js';

/**
 * A code exchange's fields for the static test client, with changes; a
 * change to `undefined` leaves the field out.
 *
 * @param code - The authorization code.
 * @param verifier - The PKCE verifier.
 * @param change - Fields to change or leave out.
 * @returns The form fields.
 */
export const codeExchange = (
  code: string,
  verifier: string,
  change: Record<string, string | undefined> = {},
): Record<string, string> => {
  const fields: Record<string, string | undefined> = {
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: TEST_CLIENT_ID,
    code_verifier: verifier,
    resource: MCP_RESOURCE,
    ...change,
  };
  return Object.fromEntries(
    Object.entries(fields).filter(
      (e): e is [string, string] => e[1] !== undefined,
    ),
  );
};
