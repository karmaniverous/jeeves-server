/**
 * The paths, access and errors sections of the guide for MCP clients, written for an MCP key: browse paths and the URLs to give people, the insider's scopes under the MCP fence, and the error codes the MCP tools answer. Pure data.
 *
 * @packageDocumentation
 */

/** The "Paths and links" section. */
export const MCP_PATHS_SECTION = `## Paths and links

Every tool's \`path\` is a browse path, \`{root}/{path}\`: \`J:\\domains\\readme.md\` → \`j/domains/readme.md\` (drop the colon, lowercase the drive, forward slashes). Convert a filesystem path with \`server_resolve_path\`.

- \`<server>/browse/<path>\` is the page people open: give them that link, and they sign in themselves.
- A download link (\`server_download_link\`) is the only link that works without signing in, until it expires.
- Your MCP key works only as \`Authorization: Bearer <key>\`. Never put it in a URL or give it to anyone.
`;

/** The "Access" section. */
export const MCP_ACCESS_SECTION = `## Access

- You act as the insider whose MCP key you hold, through the tools above, the upload route and raw file URLs (\`<server>/api/raw/<path>\`, with the key as a bearer token). Other routes that need an identity (sharing, exports, settings, the runner) answer 403 \`SERVER_FORBIDDEN\` to an MCP key.
- You reach what the insider's scopes allow, further limited by the server's MCP fence: the owner's \`mcp.scopes\` and built-in protected paths (the server's config file and its caches), which no scope opens. A path outside them answers 403 \`SERVER_OUT_OF_SCOPE\` and is left out of listings and search.
- Browsing (\`server_drives\`, \`server_browse\`, \`server_link_info\`) shows a folder that is in scope or leads to one. Reading, rendering, download links, writes and organising need every path the call names to be in scope.
- The insider can end your key at any time (signing out everywhere rotates it). After that every tool that needs the key answers 401 \`SERVER_UNAUTHORIZED\`; \`server_status\` and \`server_auth_status\` need none, and \`server_auth_status\` then says you are not signed in.
`;

/** The "Errors" section. */
export const MCP_ERRORS_SECTION = `## Errors

Every error is \`{ statusCode, code?, error, message }\`. Branch on \`code\`:

| Code | Status | Meaning |
| --- | --- | --- |
| \`SERVER_UNAUTHORIZED\` | 401 | No valid MCP key (missing, wrong or ended) |
| \`SERVER_OUT_OF_SCOPE\` / \`SERVER_FORBIDDEN\` | 403 | Outside your scopes or the fence / not open to an MCP key |
| \`SERVER_NOT_FOUND\` | 404 | Nothing there (or a path under no root) |
| \`SERVER_INVALID_PATH\`, \`SERVER_INVALID_REQUEST\`, \`FST_ERR_VALIDATION\` | 400 | Bad path, bad value, field failed the schema |
| \`SERVER_NOT_A_FILE\` / \`SERVER_NOT_A_DIRECTORY\` | 400 | Wrong kind of path |
| \`SERVER_CONFLICT\` | 409 | The file changed since you read it, or the target already exists |
| \`SERVER_TOO_LARGE\` | 413 | Over a size limit |
| \`SERVER_UNSUPPORTED_MEDIA\` | 415 | Not text (\`server_file_content\`) or not an image (\`server_file_image\`) |
| \`SERVER_CONFIRMATION_REQUIRED\` | 428 | A destructive call without \`userConfirmed: true\` |
| \`SERVER_INCOMPLETE\` | 500 | A delete, or a move or rename across drives, was only partly done: the message says what is left. Browse to see the state and tell the user; don't retry blindly |
| \`SERVER_NOT_CONFIGURED\` | 501 | The server can't do this as set up: no public URL (download links), no PlantUML jar or Java (rendering PlantUML), or no file links on this system (copying or moving a tree that holds one) |
| \`SERVER_EXPORT_FAILED\` / \`SERVER_WATCHER_UNAVAILABLE\` | 502 | The diagram didn't render / search is down |
| \`SERVER_CHROME_UNAVAILABLE\` | 503 | No browser on the server to render Mermaid |

Any other 500, with no \`code\`, is masked; the detail is in the server log.
`;
