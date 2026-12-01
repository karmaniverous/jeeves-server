/**
 * The sections of the jeeves-server skill that every client reads alike (the OpenClaw plugin's skill and the MCP guide): browse paths and routes, the access model and the error codes. Pure data.
 *
 * @packageDocumentation
 */

/** The "Paths and routes" section. */
export const PATHS_SECTION = `## Paths and routes

Browse paths are \`{root}/{path}\`: \`J:\\domains\\readme.md\` → \`j/domains/readme.md\` (drop the colon, lowercase the drive, forward slashes). Every tool's \`path\` is a browse path: convert a filesystem path with \`server_resolve_path\`.

| Prefix | Serves |
| --- | --- |
| \`/browse/<path>\` | Web UI: the link to give people |
| \`/api/raw/<path>\` | File bytes; \`?download=1\` always downloads, with the file's name |
| \`/api/export/<path>?format=…\` | PDF/DOCX (Markdown), ZIP/tar (directories, insiders only) |
| \`/api/mermaid-export/<path>\`, \`/api/plantuml-export/<path>\` | Diagram exports (formats in link info) |
| \`/api/link-info/<path>\` | Available links and export formats |
| \`/health\`, \`/status\`, \`/openapi.json\` | No credentials needed |

**Raw and export links from a share link:** content routes verify the key against the path after the prefix, so replacing \`/browse/\` with \`/api/raw/\` or \`/api/export/\` in a share URL, keeping the whole query (\`k\`, and \`exp\`, \`d\`, \`dirs\`, \`s\` when present), gives a working link. Add \`download=1\` beside them to force a download. Links carry the key as \`k\` (the old \`key\` still works; \`k\` wins).
`;

/** The "Access model" section. */
export const ACCESS_SECTION = `## Access model

- **Insiders** sign in (Google, email magic link) or use an insider/machine key; **outsiders** need a share link. Identities carry scopes (picomatch globs: \`/**\` for a tree, \`/*\` for direct children).
- **Navigation** routes (listings, link info, drives) admit an in-scope path or an ancestor of one; **content** routes (file, raw, export, diagram exports) need the path itself in scope; both accept share credentials for that path.
- **Insider** routes (share, share-for, resolve-path, search, OAuth, runner proxy, writes, mutations, cache clear, archives) need an identity; share keys get \`403 SERVER_INSIDER_REQUIRED\`. Paths they address must be in the caller's scopes. Scoped machine keys get no OAuth tokens (\`403 SERVER_FORBIDDEN\`). The runner proxy forwards only list/read jobs and runs, run, \`PATCH\` enable/disable and status; any other \`/api/runner/*\` path (the runner's \`/config\` included) is \`404 SERVER_NOT_FOUND\` for everyone.
- **Admin** routes (\`/config\`, \`/config/apply\`, \`/api/events\`) need an identity with **no scopes configured**: an unscoped insider or machine key such as the plugin's \`_plugin\`. Any scope, even \`allow: ['/**']\`, gets \`403 SERVER_FORBIDDEN\`.
- \`/status\` is public but hides \`health.events[].cmd\` and \`health.chrome.path\` from non-admin callers.
- Share links: plain links never expire unless \`expiryDays\` is given. A plain directory share covers the whole tree; \`depth\`/\`dirs\` make a deep share (each followed link or opened directory costs one level). An \`outsiderPolicy\` can restrict what may be shared outside.
`;

/** The "Errors" section. */
export const ERRORS_SECTION = `## Errors

Every API error is \`{ statusCode, code?, error, message }\`. Branch on \`code\`:

| Code | Status | Meaning |
| --- | --- | --- |
| \`SERVER_UNAUTHORIZED\` | 401 | No valid credential |
| \`SERVER_OUT_OF_SCOPE\` / \`SERVER_FORBIDDEN\` / \`SERVER_INSIDER_REQUIRED\` | 403 | Outside scopes / scoped caller on an admin route / share key on an insider route |
| \`SERVER_NOT_FOUND\` | 404 | Nothing there (or a path under no root) |
| \`SERVER_INVALID_PATH\`, \`SERVER_INVALID_REQUEST\`, \`FST_ERR_VALIDATION\` | 400 | Bad path, bad value, field failed the schema |
| \`SERVER_NOT_A_FILE\` / \`SERVER_NOT_A_DIRECTORY\` / \`SERVER_EXPORT_UNSUPPORTED\` | 400 | Wrong kind of path or format |
| \`SERVER_EXPORT_FAILED\` / \`SERVER_WATCHER_UNAVAILABLE\` | 502 | Render failed / watcher down (also for watcher-rendered exports) |
| \`SERVER_CHROME_UNAVAILABLE\` / \`SERVER_RUNNER_UNAVAILABLE\` | 503 | No Chrome for PDF / runner unreachable |
| \`SERVER_CONFLICT\` / \`SERVER_ARCHIVE_TOO_LARGE\` | 409 / 413 | Edit raced another change / directory over \`maxZipSizeMb\` |
| \`SERVER_OAUTH_REFRESH_FAILED\` / \`SERVER_NOT_CONFIGURED\` | 401 / 501 | Re-authorize / OAuth not configured |

Other codes (\`SERVER_MACHINE_KEY_NOT_ROTATABLE\`, \`SERVER_SIGN_IN_REJECTED\`, \`SERVER_EMAIL_UNAVAILABLE\`, \`SERVER_INTERNAL_KEY_MISSING\`, and 3.17's \`SERVER_CONFIRMATION_REQUIRED\` 428, \`SERVER_UNSUPPORTED_MEDIA\` 415, \`SERVER_TOO_LARGE\` 413, \`SERVER_INCOMPLETE\` 500) and every route are in the API Reference and API & Integration guides. A 500 with no \`code\` is masked; the detail is in the server log.
`;
