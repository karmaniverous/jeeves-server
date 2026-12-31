---
title: 'API & Integration Guide'
---

# API & Integration Guide

How to interact with Jeeves Server programmatically — for scripts, bots, AI assistants, and CI/CD pipelines.

## Authentication for API Access

All API requests (except `/health` and `/status`) authenticate via `?k=<insider-key>` URL parameter or session cookie; the entries MCP clients use also take an insider's MCP key as `Authorization: Bearer` (below).

> **`k`, not `key`.** Since 3.15.0 every URL the server generates carries its auth key as `k`. The old parameter name `key` is still accepted everywhere (when both are present, `k` wins), so existing links, bookmarks and webhook URLs keep working. Generated links use `k` because some agent platforms (OpenClaw among them) mask the value of any query parameter named `key` in tool output.

### MCP keys (`Authorization: Bearer`)

An insider's **MCP key**, sent as `Authorization: Bearer <key>`, is accepted only on the entries an MCP client uses: `drives`, `browse`, `fileContent`, `fileImage`, `downloadLink`, `uploadLink`, `guide`, `fileWrite`, `fileEdit`, the file and folder operations (`fileCreate`, `directoryCreate`, `pathDelete`, `pathCopy`, `pathMove`, `pathRename`), `fileUpload`, `linkInfo`, `renderDiagram`, `resolvePath`, `search`, `searchFacets`, `raw`, `export`, `exportMermaid`, `exportPlantUml` and `toolsDownload` (the catalog declares the `bearer` scheme on exactly these). Every other entry that takes an identity answers `403 SERVER_FORBIDDEN` ("MCP keys may not call this route"): sharing, clearing the export cache, block edits, key rotation, OAuth, the runner proxy and the admin routes. The key is derived from the insider's MCP seed (`insiders.<email>.mcpSeed`), never from the login seed, and is never an admin.

- **One identity per request.** A bearer header alone decides who is calling: the session cookie and every URL credential (`k`, `key`, `exp`, `d`, `dirs`, `s`) are ignored, a token that is no insider's MCP key is `401 SERVER_UNAUTHORIZED` (`toolsDownload` alone also takes a machine key's insider key as a bearer token), and a path outside the key's scopes is `403 SERVER_OUT_OF_SCOPE` with no fallback to a share key in the URL. Public routes (`/status`, `/api/auth/status`) never refuse: an invalid token makes the caller anonymous, and `/api/auth/status` reports a valid key's insider (`isAdmin: false`). Only the `Bearer` scheme counts (any case); another `Authorization` scheme is ignored. `raw` and the three exports also take an MCP key in `X-Jeeves-Event-Key`, only when the request has no bearer header, session or key in the URL (3.22); a header that is no insider's MCP key is then `401`.
- **Scopes alone decide which files.** An MCP key reaches the paths its insider's scopes allow, each at the level they give, exactly as the same person's browser session does; the server adds no limit of its own (3.22; the MCP fence and `mcp.scopes` of 3.17 to 3.21 are gone). An unscoped insider's key therefore reaches everything the roots hold, the server's config file and its secrets included. A `deny` also holds for the path a request resolves to (a doubled separator, a symbolic link or junction inside a root); `allow` rules are matched on the path as requested. The operations that create, copy, move, rename or delete refuse the server's own files for every caller. See [Sharing → MCP keys](sharing.md#mcp-keys) and [The server's own files](sharing.md#the-servers-own-files).

### The MCP endpoint

`/mcp` serves MCP clients (Streamable HTTP, stateless: `POST`; `GET` and `DELETE` answer `405`) with the tools of `@karmaniverous/jeeves-server-mcp`'s `MCP_TOOL_ENTRIES` (`server_file_content`, `server_browse`, …). It admits only an MCP key as `Authorization: Bearer <key>`: a request without one, with any other credential, with the session cookie or with `X-API-Key` is `401 SERVER_UNAUTHORIZED`, and a browser `Origin` is accepted unless `mcp.allowedOrigins` narrows it to a list of hostnames, when any other is `403` (3.19; through 3.18 only localhost was accepted). Each tool call is a request to its own route carrying only the caller's `authorization` header, so access and errors are exactly the HTTP API's (an error comes back as an error result). The instructions and the skill resource (`skill://jeeves-server/SKILL.md`, the same text as `GET /api/guide`) are assembled per session and per read. Tool settings, the image cap (`mcp.maxImageBytes`) and the body limit (from `files.createBase64MaxBytes`) are read at startup. See [Migrating to 3.17 → The MCP endpoint](migrating-to-3.17.md#the-mcp-endpoint).

### Browser Auth Gate

When an unauthenticated browser hits a SPA route (`/`, `/browse/*`, `/runner/*`, `/system`), the server returns a branded sign-in page instead of the SPA. The page shows an email login form as the primary action (when email auth is configured), with a "Sign in with Google" button below (when Google OAuth is also configured). When only Google auth is active, the Google button is shown alone. When only key auth is active, an API key required message is displayed. The page reflects instance branding (name, emoji) when configured. After successful sign-in, the user is redirected back to the originally requested page.

API routes continue returning a JSON 401 (`SERVER_UNAUTHORIZED`, see [Errors](#errors)) for programmatic clients — the sign-in page only applies to browser-navigated SPA paths.

```json
{
  "keys": {
    "ci-bot": "random-seed-string",
    "webhook": { "key": "another-seed", "scopes": ["/event"] }
  }
}
```

### Getting the derived key

The config contains **seeds**. The actual URL key is derived via HMAC:

```bash
curl -s "http://localhost:1934/insider-key" -H "X-API-Key: <seed>"
# Returns: { "key": "a1b2c3d4..." }
```

Or compute it yourself:

```javascript
const crypto = require('crypto');
function insiderKey(seed) {
  return crypto
    .createHmac('sha256', seed)
    .update('insider')
    .digest('hex')
    .substring(0, 32);
}
```

## API Endpoints

The [API Reference](./api-reference.md) lists every machine-API route with its method, path, access class, parameters and response. It is generated from the endpoint catalog (`SERVER_CATALOG` in `@karmaniverous/jeeves-server-core`), as are `GET /openapi.json` (no auth) and the SDK (`@karmaniverous/jeeves-server-sdk`), so the three always agree with the server. Call the API from TypeScript with the SDK:

```typescript
import { createServerClient } from '@karmaniverous/jeeves-server-sdk';

const server = createServerClient({
  baseUrl: 'http://localhost:1934',
  auth: { key: insiderKey },
});
const listing = await server.browse({ '*': 'd/docs' }); // `*` is the browse path
```

Behaviour the reference doesn't spell out:

- **`/health` and `/status` need no credentials.** `/status` shows event commands (`health.events[].cmd`) and the Chrome path (`health.chrome.path`) only to admins (a session or key with no scopes configured); other callers get the event names and `chrome.configured`. Recent event log entries are `GET /api/events?limit=N` (admins).
- **Downloads.** [Downloading without a browser](exports.md#without-a-browser) has every address and both ways to authenticate. `/api/raw/<path>` sends the file's own content type, always with `X-Content-Type-Options: nosniff`; HTML, XHTML, SVG and XML also carry `Content-Security-Policy: sandbox`, so they display without running script (as does the SVG of the diagram routes), except under a path the operator lists in `raw.trustedPaths` ([Setup](./setup.md)), where they run as served (listing a path trusts whoever can write there to publish script on the server's origin); types a browser doesn't show inline download, and `?download=1` (or `true`) downloads any type with `Content-Disposition: attachment; filename="<ASCII fallback>"; filename*=UTF-8''<percent-encoded name>` (RFC 6266). `/api/link-info/<path>` returns `pageUrl`, `rawUrl`, `downloadUrl` (`rawUrl?download=1`; null for directories) and `exportLinks`.
- **Share credentials on content routes.** Content and navigation routes (`/api/path`, `/api/file`, `/api/raw`, `/api/export`, `/api/mermaid-export`, `/api/plantuml-export`, `/api/link-info`) verify `?k=` against the content path after the route prefix, so a share link's query string works on all of them. Writes, block edits, `DELETE /api/export-cache` and directory archives (`zip`, `tar`) need an insider (`403 SERVER_INSIDER_REQUIRED` for share keys; a `downloadLink` link for `zip` or `tar` acts as the insider who made it).
- **Folder listings in batches.** `browse` of a folder takes optional `sort` (`name`, `size`, `modified`, `type`), `order` (`asc`, `desc`), `name` and `type` filters, `limit` (1-500) and `cursor`; with any of them it answers one batch with `total`, `extensions` and `nextCursor` (absent at the end), and entries gain `modifiedAt`. Pass `nextCursor` back as `cursor` for the same folder with the same sort and filters (any other cursor is `400 SERVER_INVALID_REQUEST`); entries added or removed between batches never make another row skipped or repeated, though under a size or modified sort an entry whose own size or time changes between batches can move past the cursor (shown twice or not at all). Without these parameters the reply is the whole folder, as before. For example: `server.browse({ '*': 'd/docs', sort: 'modified', order: 'desc', limit: 100 })`.
- **File and folder operations.** `fileCreate`, `fileUpload`, `directoryCreate`, `pathDelete`, `pathCopy`, `pathMove` and `pathRename` (insiders and MCP keys, within their scopes) never overwrite (`409 SERVER_CONFLICT`); `fileUpload` replaces a file only with `replace=1` and a precondition (next points). `fileUpload` (`PUT /api/upload/*`) takes the new file's raw bytes as the body (`application/octet-stream`, or no `Content-Type`), up to `files.uploadMaxMb`: `curl -T report.pdf -H "Authorization: Bearer <key>" https://<server>/api/upload/d/report.pdf`, or `await server.fileUpload({ '*': 'd/report.pdf', body: bytes })`. Delete, move and rename need `userConfirmed: true`, set only after the user agreed to that exact operation: without it they change nothing and answer `428 SERVER_CONFIRMATION_REQUIRED`, whose message says what would happen. `dryRun: true` answers the preview `{ dryRun: true, paths, entries, bytes, crossDrive }` instead. Copies appear complete or not at all; a move across drives is a copy, then a delete of the source, and `500 SERVER_INCOMPLETE` means the destination is complete but the source could not all be removed. For example: `await server.pathDelete({ '*': 'd/old', dryRun: true })`, then, after asking, `await server.pathDelete({ '*': 'd/old', userConfirmed: true })`. See [Migrating to 3.17 → File and folder operations](./migrating-to-3.17.md#file-and-folder-operations).
- **Replacing a file by upload.** `PUT /api/upload/*?replace=1` (3.18) replaces an existing file with the body, only over the version the caller names: `If-Match: <sha256>` (the hash `fileContent` answers; quotes allowed) or `expectedSha256=<sha256>` in the query. Without either the answer is `400 SERVER_INVALID_REQUEST`, sent before the body is read; with both and different, `400`; when the file no longer holds that version, `409 SERVER_CONFLICT`; a missing file is `404`, a folder `400 SERVER_NOT_A_FILE`; nothing is written in any of these. The body is written as every write is (temporary file, then rename, under the file's lock) and the answer is `{ replaced, size, sha256 }`. It logs `file_replaced`. Without `replace`, the route still never overwrites, and `If-Match` is ignored. For example: `curl -T report.pdf -H "If-Match: <sha256>" -H "Authorization: Bearer <key>" "https://<server>/api/upload/d/report.pdf?replace=1"`, or `await server.fileUpload({ '*': 'd/report.pdf', body: bytes, replace: '1', expectedSha256: sha256 })`.
- **Upload links.** `POST /api/upload-link/*` (`uploadLink`, insiders and MCP keys, never a share credential; 3.18) with `{ mode: 'create' }` or `{ mode: 'replace', expectedSha256? }` answers `{ url, exp, mode, expectedSha256? }`: an absolute URL on the upload route for that one path as spelt, which uploads with no other credential (`curl -T <file> "<url>"`). A create link needs a new name in an existing folder (an existing path is `409`, a missing folder `404`, a reserved name `400`); a replace link needs an existing file (`404`) and names the version it replaces, the `expectedSha256` given (`409` if already stale) or the file's current hash. The key is derived for this purpose alone from the issuer's own seed and covers the path, the expiry, the mode and the hash: an MCP key signs with its insider's MCP seed (Rotate MCP key and Revoke all sessions end the link), a machine key with its own seed, a browser session with the insider's login seed (Rotate share key and Revoke all sessions). It expires after `files.uploadLinkTtlMinutes` (default 15, at most 60) and logs `upload_link_issued`. When used, it acts as its issuer as that identity stands now: its scopes are checked again (`403`), and a link changed in any part, expired or ended is `401`. It works once without stored state: a second create answers `409` because the file exists, a second replace `409` because the content changed. Accepted gaps: a replace link works again if the file returns to the signed content before it expires, and a create link if the file is deleted. It needs a public origin, as `downloadLink` does (`501` otherwise). For example: `const { url } = await server.uploadLink({ '*': 'd/big.zip', mode: 'create' })`.
- **Path form.** A route path (`*`) is a browse path (`d/docs/a.md`); one leading `/` is accepted (`/api/file//d/docs/a.md`), and a path that still starts with `/` is `400 SERVER_INVALID_PATH`. An empty segment anywhere in it is read as none (`d//docs/a.md` is `d/docs/a.md`, as `d/docs//a.md` always was), except on the file and folder operations below, which refuse a path or destination not spelt plainly (an empty or `.` segment, or on Windows a backslash) with `400 SERVER_INVALID_PATH`. Such a spelling never gets a scope error.
- **Access levels.** An entry of a scope can have a level (`read`, `write`, `destructive`; [Setup → Levels](setup.md#levels), 3.24). Only for a caller whose scopes have one, `browse` (the folder and each entry), `drives` and `fileContent` answer `level`, the highest one allowed there, or `null` for a folder that only leads to an allowed one. Without the field, whoever sees a file may do everything with it. To ask beforehand, call `GET /api/auth/status?check=<path>`, with `check` up to 50 times: `access` answers `{ path, level }` for each, in order, whether or not the file exists yet, and `null` outside the scopes. `/runner`, `/event` and `/jeeves-tools` can be asked about too. A caller without an identity (no credential, or a share link) gets no `access`. The answer is for showing: each call is checked again.
- **Scopes.** Directory listings and link info admit ancestors of in-scope paths (for navigation) and list only reachable entries (and count only those, in `total` and a subfolder's `itemCount`); every other content route requires the path itself to be in scope (`403 SERVER_OUT_OF_SCOPE`). Insider routes that take a path in the body or query (`share`, `search`, `resolve-path`) check it against the caller's scopes. See [Sharing → How scopes are enforced](sharing.md#how-scopes-are-enforced).
- **Admin routes.** `/config`, `/config/apply` and `/api/events` accept only identities with no scopes configured: an unscoped insider session or machine key (such as the OpenClaw plugin's key, its consumer slice `consumers.jeeves-server-openclaw.key` or `keys._plugin`). Any configured scope, even `allow: ['/**']`, gets `403 SERVER_FORBIDDEN`, and so does every MCP key. `GET /config` and the config `POST /config/apply` answers show every secret as `[REDACTED]` (through jeeves' `redact` option, before any `?path=` JSONPath, so no expression reaches one), consumer slices' `$secrets` fields included; a patch that writes `[REDACTED]` back where a secret goes is refused with `400 JEEVES_CONFIG_REDACTED_WRITE`, naming the paths, and nothing is written.
- **Key rotation.** `POST /api/rotate-key` takes a session or an insider-seed insider key (machine keys get `403 SERVER_MACHINE_KEY_NOT_ROTATABLE`), logs `insider_key_rotated` and answers `{ ok, keyCreatedAt, invalidates: ['insiderKey', 'outsiderLinks'] }`: the insider key and every outsider link the insider signed stop working. If the new seed can't be written to the config file, it answers 500 (409 `SERVER_CONFLICT` while another config write holds the file's lock) and nothing is rotated or logged. The legacy `POST /rotate-key` and `GET /share` were removed in 3.16.0 (see [Migrating to 3.16](./migrating-to-3.16.md)).
- **Session revocation.** `POST /api/revoke-sessions` with `{ target: 'self' }` ends every session of the calling insider and rotates their MCP key; `{ target: 'all', confirmHost }` (insiders with no scopes; `confirmHost` is the host name of `publicUrl`, case aside, else `400 SERVER_INVALID_REQUEST`) ends every insider's sessions and rotates every existing MCP key. It takes a browser session only: a machine key or MCP key is `403 SERVER_FORBIDDEN`, an insider-seed key or no credential `401 SERVER_UNAUTHORIZED`, and the SDK sends no key to it. It answers `{ target, revokedAt }` with `Cache-Control: no-store` and a fresh session cookie, so the calling browser stays signed in. A failed config write answers 500 (409 `SERVER_CONFLICT` under a held lock), sets no cookie and logs nothing (the file is unchanged unless only the reload failed; the revocation then takes effect at the next restart). See [Sharing → Key rotation and session revocation](sharing.md#key-rotation-and-session-revocation).
- **MCP key.** `GET /api/mcp-key` (`mcpKey`) answers the calling insider's MCP key `{ key, createdAt, url }` (`key` and `createdAt` null before one exists; `url` is the public `/mcp` URL, null when the instance knows no public origin) and writes nothing. `POST /api/mcp-key` (`mcpKeyCreate`) creates it on first use (logging `mcp_key_created`) or answers the existing one unchanged; `POST /api/mcp-key/rotate` (`mcpKeyRotate`) replaces it (logging `mcp_key_rotated`), so every client using the old key stops working, while sessions, the share key and share links are untouched. All three take a browser session only (a machine key or MCP key is `403 SERVER_FORBIDDEN`, an insider-seed key or no credential `401 SERVER_UNAUTHORIZED`), answer `Cache-Control: no-store`, and write the config file under its lock and reload it at once, so a new key works immediately; a failed write answers 500 (409 `SERVER_CONFLICT` under a held lock) and logs nothing. The web UI's Connect page uses them.
- **jeeves-tools.** `GET /jeeves-tools/:file` (`toolsDownload`; 3.22) serves the npm package file and the `jeeves-admin` plugin of an instance that offers them, to callers whose scopes allow `/jeeves-tools`; `downloadLink` with `jeeves-tools/<file>` makes an expiring link to either: on this route, not `/api/raw`, and signed as an upload link is, so what ends an upload link by the same caller ends it, as does losing access. See [Offering jeeves-tools](claude-plugin.md#offering-jeeves-tools).
- **Reading for MCP clients.** `GET /api/image/*` (`fileImage`) answers a PNG, JPEG, GIF or WebP file's bytes with its real type (told from its first bytes, not its name), up to `mcp.maxImageBytes` (default 5 MiB, else `413 SERVER_TOO_LARGE`); any other file is `415 SERVER_UNSUPPORTED_MEDIA`. `GET /api/download-link/*` (`downloadLink`, insiders and MCP keys, never a share credential) answers `{ url, exp }`: an absolute link. With `format` (3.22: `pdf`, `docx`, `zip`, `tar`, `svg`, `png`, `eps`) it is a link to that export of the path, folders included, on the export's own route, for that path and format alone; it acts as whoever made it and is signed as an upload link is, so what ends an upload link by the same caller ends it, and a format the path doesn't have is `400 SERVER_EXPORT_UNSUPPORTED`. Without it, it is a link to exactly one file (a folder is `400 SERVER_NOT_A_FILE`) on `/api/raw` with `download=1`, valid for that path as spelt and nothing beneath it, signed with a key derived from the caller's own (an MCP key's from its insider's login seed), expiring after `files.downloadLinkTtlMinutes` (default 60, at most 1440); anyone holding it can download the file until then, and Rotate share key ends an insider's (a machine key's ends with a new seed). A link to jeeves-tools differs (above). Each one logs `download_link_issued` (with `format` for an export); without a public origin (`publicUrl`, or forwarded headers under `trustProxyHeaders`; for an MCP key `publicUrl` only) it is `501 SERVER_NOT_CONFIGURED`. `GET /api/guide` (`guide`) answers the jeeves-server guide for MCP clients as `text/markdown`. `fileContent` takes three optional query fields, and answers as before without them: `binary=refuse` (a file that isn't text is `415 SERVER_UNSUPPORTED_MEDIA`, naming `fileImage` for an image and `downloadLink` otherwise), `maxBytes=<n>` (a larger text file is `413 SERVER_TOO_LARGE` naming `downloadLink`) and `links=1` (a Markdown reply adds `links: [{ href, path, url? }]`, each link written in the document that leads to a path the caller may read, resolved as the web view resolves it, with its browse path and page URL; a share credential gets an empty list, and `content` is never changed). For example: `await server.fileContent({ '*': 'd/docs/plan.md', raw: '1', links: '1' })`.
- **Reading part of a file.** `fileContent` takes three more optional query fields (3.18), for text files only, and answers as before without them. `startLine` and `lineCount` (1-based; `startLine` defaults to 1, `lineCount` to the rest of the file) answer only those lines as `content`, with their own line endings, plus `lineStart`, `lineEnd` and `totalLines`; a final line break ends the last line, so `a\nb\n` has two lines. `maxBytes` then limits the lines returned, not the file (413 says to ask for fewer lines); one line longer than `maxBytes` can't be read in pieces. A `startLine` past the end is `400 SERVER_INVALID_REQUEST`. `find` (literal text, case-sensitive, at most 1,000 characters, no line break) answers no `content` but `matches`: up to 50 matching lines as `{ line, column, text, clipped }`, one per line, where `column` is the 1-based position of the first match and `text` is the line, or 400 characters of it around the match when `clipped`; with `totalMatches` (matching lines among the lines searched) and `truncated`. `find` with `startLine` or `lineCount` searches only those lines, and a truncated reply carries `nextStartLine`, the `startLine` that continues (with `lineCount`, the `lineCount` that continues the same lines is `lineEnd - nextStartLine + 1`). Columns and both limits count Unicode code points. In every such reply `sha256` is of the whole file, the source is never rendered (`html`, `headings` and `links` are not sent, with or without `raw`), a file that isn't text is `415 SERVER_UNSUPPORTED_MEDIA` and one over `files.textMaxMb` (default 32 MiB, at most 128) is `413 SERVER_TOO_LARGE`. For example: `await server.fileContent({ '*': 'd/log.md', find: 'Decision 42' })`, then `await server.fileContent({ '*': 'd/log.md', startLine: 1180, lineCount: 40 })`.
- **Writing only what you read.** Every `fileContent` reply that carries `content` also carries `sha256`, the hex SHA-256 of the file's bytes. Send it back as `fileWrite`'s `expectedSha256`: if the file changed since, the write answers `409 SERVER_CONFLICT` and writes nothing (read again, reapply the change, write with the new hash). It is compared under the file's lock, so no write slips in between. An MCP key must send it (`400 SERVER_INVALID_REQUEST` otherwise), and so must everyone for the server's own config file (3.22); other callers may leave it out and overwrite as before. `fileWrite` and `fileCreate` answer the new `sha256`. For example: `const { content, sha256 } = await server.fileContent({ '*': 'd/plan.md', raw: '1' })`, then `await server.fileWrite({ '*': 'd/plan.md', content: edited, expectedSha256: sha256 })`.
- **Changing part of a file.** `POST /api/edit-file/*` (`fileEdit`, insiders and MCP keys, 3.18) applies `edits`, an ordered list of `{ oldText, newText, count? }`, to an existing text file without the caller sending the rest of it. Matching is literal (no regular expressions) and case-sensitive; each edit works on the text as the earlier ones left it and must match exactly `count` times (default 1), all of which are replaced. If any edit doesn't, nothing is written and the answer is `400 SERVER_INVALID_REQUEST` naming the edit (`edits[2]`) and the matches found. An `oldText` is matched as sent first, and only if that doesn't give `count` matches again with its line breaks written as the file's own (its first line break), so text sent with `\n` matches a CRLF file; `newText` is written with the line ending at the match (the one inside the matched text, else the file's own), and no byte outside the replaced spans changes. An empty `oldText`, or one equal to `newText`, fails validation (400). `expectedSha256` works as for `fileWrite` (409 when the file changed; an MCP key must send it). The file must be text (`415` otherwise), valid UTF-8 (`400`; a byte order mark is kept) and within `files.textMaxMb` (`413`); the body is at most 1 MiB and holds at most 100 edits (more answers `400 SERVER_INVALID_REQUEST` naming the limit; both limits are fixed). The answer is `{ path, size, sha256, diff, diffTruncated }`: the new hash, and a unified diff with 3 lines of context, cut at 64 KiB when `diffTruncated`. `dryRun: true` answers the same with `dryRun: true` and writes nothing. Edits that leave the text as it was (they undo each other) answer an empty `diff` and write and log nothing. `oldText` and `newText` must be whole characters (half a surrogate pair fails validation), and a match never takes half of a `\r\n`. The write lands as every write does (next point) and logs `file_edited` with the number of edits. For example: `await server.fileEdit({ '*': 'd/plan.md', edits: [{ oldText: 'Q3', newText: 'Q4' }], expectedSha256: sha256 })`.
- **How a write lands.** `fileWrite`, `fileEdit` and the editor's block edits (`fileMutate`) write the new content to a hidden temporary file beside the file (`.<name>.jeeves-tmp-<id>`) and rename it over the file, under a lock on the file's real path, so a failed write leaves the old content and a symbolic link keeps leading to its target. Hard links to the file are broken; see [Migrating to 3.18](./migrating-to-3.18.md#the-write-path) for what else differs on disk. Each write logs an event (`file_written`, `file_edited`, `file_block_edited`) with the actor, browse path, size and hash, never the content.
- **Writing the server's own config file.** A write to it (`fileWrite`, `fileEdit`, a replacing upload; by scope, as any file) also takes the config's lock, answers 409 `SERVER_CONFLICT` while another write holds it, and is loaded at once (3.22). When the file as written can't be loaded, the write still answers 200, with `config: { loaded: false, error }`: the running server keeps its settings, and wouldn't start again until the file is repaired. `POST /config/apply` instead refuses an invalid change (400), and names the settings that wait for a restart in `restartRequired` ([Setup → What needs a restart](./setup.md#what-needs-a-restart)).
- **Temporary files are unreachable.** A path whose name, or a folder on the way to it, is a temporary file's (`.<name>.jeeves-tmp-<hex>`, any letter case) answers `404 SERVER_NOT_FOUND` on every route, for every caller, and such a name for a new file or folder (create, upload, or the new name of a copy, move or rename) answers `400 SERVER_INVALID_REQUEST`. Listings, counts, folder archives, `links` and search leave them out, a folder copy skips them, and a folder delete removes them. An entry parked by a case-only rename (`.<name>.jeeves-tmp-keep-<id>`) stays reachable.
- **Diagram rendering.** `POST /api/render-diagram` renders Mermaid or PlantUML from `source` or from a file `path` (exactly one; the path is checked against the caller's scopes) to PNG (default) or SVG. PlantUML runs on the local jar only, with URL and standard-library includes and no local file includes, for every caller; Mermaid runs with `securityLevel: 'strict'`. Every local diagram render the server runs (`renderDiagram` for every caller, page-view diagrams, diagram exports and diagrams in PDF/DOCX exports) takes a slot of one pool of `diagrams.render.maxConcurrent` (default 4), first come, first served; a render waits for a slot within `diagrams.render.timeoutMs`, and a `renderDiagram` still waiting then answers 502 and never starts. A render on a remote PlantUML server takes no slot. Limits: `diagrams.render.maxSourceBytes` and `mcp.maxImageBytes` (413 `SERVER_TOO_LARGE`), `diagrams.render.timeoutMs` (502 `SERVER_EXPORT_FAILED`); a source the jar refuses (a local include, a syntax error) is 400 `SERVER_INVALID_REQUEST` with PlantUML's message, never a picture of the error; PlantUML without Java or the jar is 501 `SERVER_NOT_CONFIGURED` (a missing Java is found only once a render slot is taken, so with the pool full such a host answers 502 after `diagrams.render.timeoutMs`, [#347](https://github.com/karmaniverous/jeeves-server/issues/347)). See [Exports → PlantUML includes and MCP keys](exports.md#plantuml-includes-and-mcp-keys).
- **OAuth.** `provider` and `account` may only contain letters, digits, `.`, `_`, `-`, `@` and `+` (so `jason@johngalt.id` works), and may not be `.` or `..`; anything else is `400 SERVER_INVALID_REQUEST`.
- **Events.** `POST /event` takes a JSON object (anything else is `400 FST_ERR_VALIDATION`). Unmatched webhook bodies are logged in full up to 256 KiB; larger ones are cut at the cap and carry `truncated: true` and `originalBytes`.
- **Sign-in pages** (`/auth/magic/verify`, `/auth/magic/callback`, `/oauth/callback`, `/go/:slug`) are browser routes, not catalog entries: they answer with pages and redirects.

## Errors

Since 3.16.0 every JSON route answers an error with Fastify's standard error body:

```json
{
  "statusCode": 404,
  "code": "SERVER_NOT_FOUND",
  "error": "Not Found",
  "message": "File not found"
}
```

Branch on `code`, never on `message` (it is for people and may change). The codes and their statuses are exported by `@karmaniverous/jeeves-server-core` as `SERVER_ERROR_CODES` and `SERVER_ERROR_STATUS`:

| Status | Code | When |
| --- | --- | --- |
| `400` | `SERVER_INVALID_PATH` | A path that is empty, has a `..` segment, or isn't absolute where it must be; a route path that still starts with `/` after the one accepted; a file or folder operation's path not spelt plainly; a refused file or folder name |
| `400` | `SERVER_INVALID_REQUEST` | A request field is missing or invalid (a line range, a mutation's fields, an OAuth origin, a diagram source PlantUML refuses) |
| `400` | `SERVER_NOT_A_FILE` / `SERVER_NOT_A_DIRECTORY` | A file route (a download link included) addressed a directory, or the reverse |
| `400` | `SERVER_EXPORT_UNSUPPORTED` | No export in that format for that path |
| `401` | `SERVER_UNAUTHORIZED` | No valid credential for the route |
| `401` | `SERVER_OAUTH_REFRESH_FAILED` | A stored OAuth credential expired and could not be refreshed: authorize again |
| `403` | `SERVER_FORBIDDEN` | Known caller, but not allowed (e.g. `/api/events` for a scoped insider, an MCP key on a route that doesn't take one, a non-browser identity on a browser-only route, a protected path such as the server's config) |
| `403` | `SERVER_OUT_OF_SCOPE` | The path is outside the caller's scopes, or they allow only a lower level there (the message names the missing one) |
| `403` | `SERVER_INSIDER_REQUIRED` | A share key on an insider-only route |
| `403` | `SERVER_MACHINE_KEY_NOT_ROTATABLE` | Key rotation with a machine key (machine seeds rotate in config) |
| `403` | `SERVER_SIGN_IN_REJECTED` | Sign-in refused for that account |
| `404` | `SERVER_NOT_FOUND` | Nothing there (file, directory, page, route, credential, or a path under no root) |
| `409` | `SERVER_CONFLICT` | A change raced another change to the same file (an upload replace or upload link over a version the file no longer holds included), or the target of a create, copy, move, rename or upload exists |
| `413` | `SERVER_ARCHIVE_TOO_LARGE` | The directory exceeds `maxZipSizeMb` |
| `413` | `SERVER_TOO_LARGE` | Content over a size limit the route checks (base64 content, an upload, a copy, `maxBytes`, an image, a diagram); a body over the route's own limit is Fastify's `FST_ERR_CTP_BODY_TOO_LARGE` (an upload over `files.uploadMaxMb` is always `SERVER_TOO_LARGE`) |
| `415` | `SERVER_UNSUPPORTED_MEDIA` | A file the route can't return in the asked form (not a supported image, a binary where text was asked for); the message names `downloadLink` |
| `428` | `SERVER_CONFIRMATION_REQUIRED` | A delete, move or rename without `userConfirmed: true`: nothing was done; the message says what would happen |
| `500` | `SERVER_INTERNAL_KEY_MISSING` | The server has no `_internal` key, which the route needs |
| `500` | `SERVER_EMAIL_UNAVAILABLE` | The sign-in email could not be sent |
| `500` | `SERVER_INCOMPLETE` | A folder delete or cross-drive move failed part-way; the message lists what was done and what is left |
| `501` | `SERVER_NOT_CONFIGURED` | The feature is not configured on this server (OAuth, a public origin for download links, Java for diagram renders, file links a copy must recreate) |
| `502` | `SERVER_EXPORT_FAILED` | The document or diagram did not render |
| `502` | `SERVER_WATCHER_UNAVAILABLE` | jeeves-watcher failed or could not be reached |
| `503` | `SERVER_CHROME_UNAVAILABLE` | No usable Chrome for an export (check `chromePath`) |
| `503` | `SERVER_RUNNER_UNAVAILABLE` | jeeves-runner could not be reached |

Any other failure is a `500` with no `code` and a generic message; the details go to the server log only. The runner proxy forwards only its catalog entries (list jobs, read a job, its runs, run a job, `PATCH` enable/disable, runner status) to jeeves-runner; any other `/api/runner/*` request is `404 SERVER_NOT_FOUND` and never reaches the runner. Runner errors come back with the runner's status, code, message and `Retry-After`; the `error` text follows the status. Request validation failures are `400 FST_ERR_VALIDATION`. Browser routes (the SPA, `/auth/*`, magic link pages, `/oauth/callback`, `/go`) answer with pages and redirects instead.

## Converting Windows Paths to URLs

```
D:\\docs\\design.md  →  /d/docs/design.md
E:\\projects\\foo    →  /e/projects/foo
```

**Conversion formula:**

1. Replace backslashes with forward slashes
2. Replace the drive letter + colon with lowercase letter
3. Prepend the route prefix (`/browse/` for SPA, `/api/file/` for API, `/path/` for legacy)

```javascript
function winPathToUrl(winPath, prefix = '/browse/') {
  return (
    prefix +
    winPath
      .replace(/\\\\/g, '/')
      .replace(/^([A-Z]):/, (_, d) => d.toLowerCase())
  );
}
```

## Generating Share Links

### Insider links

```javascript
const insiderKey = computeInsiderKey(seed);
const url = \`https://jeeves.example.com/browse/d/docs/design.md?k=\${insiderKey}\`;
```

### Outsider links (path-scoped)

```javascript
const crypto = require('crypto');

function outsiderKey(seed, path) {
  const normalized = path.toLowerCase().replace(/^\/+|\/+$/g, '');
  return crypto
    .createHmac('sha256', seed)
    .update(normalized)
    .digest('hex')
    .substring(0, 32);
}
```

See the [Sharing](sharing.md) guide for details on expiring links and directory sharing.

## For AI Assistants

If you're an AI assistant working with Jeeves Server:

1. **Outside OpenClaw, connect to `/mcp`** with an MCP key (`Authorization: Bearer <key>`): its `server_*` tools and the `server_guide` tool cover reading, writing and organising files.
2. **Inside OpenClaw, use the plugin** if available — it provides tools for browsing (`server_browse`, `server_link_info`, `server_drives`, `server_resolve_path`), sharing (`server_share`), export links (`server_export` returns a download URL, `server_export_cache_clear`), file mutation (`server_file_write`, `server_file_mutate`), auth (`server_auth_status`), events (`server_event_status`), OAuth credential management (`oauth_authorize`, `oauth_status`, `oauth_token`) and the service (`server_status`, `server_config`, `server_config_apply`, `server_service`)
3. **Convert Windows paths** to URL paths using the formula above
4. **Use `/health`** for liveness checks and **`/status`** for details (no auth required for either)
5. **Prefer `/browse/` routes** for links you share with humans (renders the SPA)
6. **Download files, PDFs, Word documents and archives** with `downloadLink` or the `/api/export/` routes: [Without a browser](exports.md#without-a-browser)
