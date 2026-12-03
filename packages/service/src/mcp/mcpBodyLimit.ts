/**
 * `/mcp`'s body limit (Decision 53): room for the largest `contentBase64` `fileCreate` accepts (`files.createBase64MaxBytes`, base64-encoded) plus a fixed allowance for the JSON-RPC envelope and the other arguments. Computed once at startup. Pure.
 *
 * @packageDocumentation
 */

/** Room for the JSON-RPC envelope and the tool's other arguments. */
export const MCP_ENVELOPE_BYTES = 16 * 1024;

/**
 * The largest `/mcp` request body.
 *
 * @param createBase64MaxBytes - `files.createBase64MaxBytes`: decoded bytes.
 * @returns Bytes: the base64 length of that many bytes plus
 *   {@link MCP_ENVELOPE_BYTES}.
 */
export function mcpBodyLimit(createBase64MaxBytes: number): number {
  return 4 * Math.ceil(createBase64MaxBytes / 3) + MCP_ENVELOPE_BYTES;
}
