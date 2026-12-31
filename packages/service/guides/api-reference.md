---
title: API Reference
---

<!-- Generated from SERVER_CATALOG by the build (`npm run api-reference`, packages/service). Do not edit. -->

# API Reference

Every machine-API route of jeeves-server is an entry of its endpoint catalog, `SERVER_CATALOG` in `@karmaniverous/jeeves-server-core`. This page is generated from it. The same catalog yields `GET /openapi.json` (served without credentials, also shipped as `@karmaniverous/jeeves-server-core/openapi.json`), the SDK (`createServerClient` in `@karmaniverous/jeeves-server-sdk`, one method per entry, named as the headings below) and the OpenClaw plugin's tools.

- **Requests are validated** against the entry's schemas; a request that fails gets `400` with code `FST_ERR_VALIDATION`.
- **Errors** share one body, `{ statusCode, code?, error, message }`; the `SERVER_*` codes are listed in [API & Integration: Errors](./api-integration.md#errors).
- **Credentials:** an insider, machine or share key as the `k` query parameter, or the `jeeves_session` cookie; the key-exchange routes (`/key`, `/insider-key`) take the raw machine seed in `X-API-Key`. Each entry's **Access** line says which it accepts (see [Insiders, Outsiders & Sharing](./sharing.md)).

## Share credentials

Navigation and content entries also accept a share link's query parameters: `k` (the path key), `exp` (expiry, Unix ms, for expiring links), `d`, `dirs` and `s` (deep shares) and `key` (legacy name of `k`). A share link's parameters work unchanged on every route under the same path: replace `/browse/` with `/api/raw/` or `/api/export/` and keep the query string.

## Entries

| Entry | Method | Path | Access |
| --- | --- | --- | --- |
| [`status`](#status) | `GET` | `/status` | public |
| [`config`](#config) | `GET` | `/config` | admin |
| [`configApply`](#configapply) | `POST` | `/config/apply` | admin |
| [`health`](#health) | `GET` | `/health` | public |
| [`authStatus`](#authstatus) | `GET` | `/api/auth/status` | public |
| [`sendMagicLink`](#sendmagiclink) | `POST` | `/api/auth/magic` | public |
| [`pathKey`](#pathkey) | `GET` | `/key` | machineSeed |
| [`insiderKey`](#insiderkey) | `GET` | `/insider-key` | machineSeed |
| [`search`](#search) | `POST` | `/api/search` | insider |
| [`searchFacets`](#searchfacets) | `GET` | `/api/search/facets` | insider |
| [`drives`](#drives) | `GET` | `/api/drives` | navigation |
| [`browse`](#browse) | `GET` | `/api/path/*` | navigation |
| [`fileContent`](#filecontent) | `GET` | `/api/file/*` | content |
| [`fileWrite`](#filewrite) | `PUT` | `/api/file/*` | content+insider |
| [`fileEdit`](#fileedit) | `POST` | `/api/edit-file/*` | content+insider |
| [`fileMutate`](#filemutate) | `POST` | `/api/file/*` | content+insider |
| [`raw`](#raw) | `GET` | `/api/raw/*` | content |
| [`export`](#export) | `GET` | `/api/export/*` | content |
| [`exportCacheClear`](#exportcacheclear) | `DELETE` | `/api/export-cache/*` | content+insider |
| [`exportMermaid`](#exportmermaid) | `GET` | `/api/mermaid-export/*` | content |
| [`exportPlantUml`](#exportplantuml) | `GET` | `/api/plantuml-export/*` | content |
| [`linkInfo`](#linkinfo) | `GET` | `/api/link-info/*` | navigation |
| [`diagram`](#diagram) | `GET` | `/api/diagram/:type/:hash` | public |
| [`renderDiagram`](#renderdiagram) | `POST` | `/api/render-diagram` | insider |
| [`publicContent`](#publiccontent) | `GET` | `/api/public-content/:slug` | public |
| [`fileImage`](#fileimage) | `GET` | `/api/image/*` | content |
| [`downloadLink`](#downloadlink) | `GET` | `/api/download-link/*` | content+insider |
| [`guide`](#guide) | `GET` | `/api/guide` | insider |
| [`fileCreate`](#filecreate) | `POST` | `/api/create-file/*` | content+insider |
| [`fileUpload`](#fileupload) | `PUT` | `/api/upload/*` | content+insider |
| [`uploadLink`](#uploadlink) | `POST` | `/api/upload-link/*` | content+insider |
| [`directoryCreate`](#directorycreate) | `POST` | `/api/create-directory/*` | content+insider |
| [`pathDelete`](#pathdelete) | `POST` | `/api/delete/*` | content+insider |
| [`pathCopy`](#pathcopy) | `POST` | `/api/copy/*` | content+insider |
| [`pathMove`](#pathmove) | `POST` | `/api/move/*` | content+insider |
| [`pathRename`](#pathrename) | `POST` | `/api/rename/*` | content+insider |
| [`share`](#share) | `POST` | `/api/share` | insider |
| [`shareFor`](#sharefor) | `POST` | `/api/util/share-for` | insider |
| [`contentLink`](#contentlink) | `GET` | `/api/content-link/:file` | public |
| [`readmeLink`](#readmelink) | `GET` | `/api/readme-link` | public |
| [`resolvePath`](#resolvepath) | `GET` | `/api/resolve-path` | insider |
| [`rotateKey`](#rotatekey) | `POST` | `/api/rotate-key` | insider |
| [`receiveEvent`](#receiveevent) | `POST` | `/event` | eventKey |
| [`listEvents`](#listevents) | `GET` | `/api/events` | admin |
| [`eventLink`](#eventlink) | `POST` | `/api/event-link` | admin |
| [`record`](#record) | `POST` | `/api/record` | insider |
| [`sharing`](#sharing) | `POST` | `/api/transcript-sharing` | insider |
| [`transcriptSetting`](#transcriptsetting) | `PUT` | `/api/transcript-setting` | insider |
| [`transcriptPass`](#transcriptpass) | `POST` | `/api/transcript-pass` | public |
| [`transcript`](#transcript) | `POST` | `/api/transcript` | insider |
| [`oauthStart`](#oauthstart) | `POST` | `/api/oauth/start` | insider |
| [`oauthStatus`](#oauthstatus) | `GET` | `/api/oauth/status` | insider |
| [`oauthToken`](#oauthtoken) | `GET` | `/api/oauth/token` | insider |
| [`runnerListJobs`](#runnerlistjobs) | `GET` | `/api/runner/jobs` | insider |
| [`runnerGetJob`](#runnergetjob) | `GET` | `/api/runner/jobs/:id` | insider |
| [`runnerListRuns`](#runnerlistruns) | `GET` | `/api/runner/jobs/:id/runs` | insider |
| [`runnerRunJob`](#runnerrunjob) | `POST` | `/api/runner/jobs/:id/run` | insider |
| [`runnerEnableJob`](#runnerenablejob) | `PATCH` | `/api/runner/jobs/:id/enable` | insider |
| [`runnerDisableJob`](#runnerdisablejob) | `PATCH` | `/api/runner/jobs/:id/disable` | insider |
| [`runnerStatus`](#runnerstatus) | `GET` | `/api/runner/status` | insider |
| [`systemStatus`](#systemstatus) | `GET` | `/api/system-status` | admin |
| [`revokeSessions`](#revokesessions) | `POST` | `/api/revoke-sessions` | insider |
| [`mcpKey`](#mcpkey) | `GET` | `/api/mcp-key` | insider |
| [`mcpKeyCreate`](#mcpkeycreate) | `POST` | `/api/mcp-key` | insider |
| [`mcpKeyRotate`](#mcpkeyrotate) | `POST` | `/api/mcp-key/rotate` | insider |
| [`grants`](#grants) | `GET` | `/api/grants` | insider |
| [`grantRevoke`](#grantrevoke) | `DELETE` | `/api/grants/:id` | insider |
| [`claudeMarketplace`](#claudemarketplace) | `GET` | `/claude/marketplace.json` | public |
| [`claudeArchive`](#claudearchive) | `GET` | `/claude/:file` | public |
| [`claudeDashboard`](#claudedashboard) | `GET` | `/api/claude` | insider |
| [`toolsDownload`](#toolsdownload) | `GET` | `/jeeves-tools/:file` | insider |

### status

`GET /status`

Get server service health, version, and uptime.

**Access:** `public`: anyone (a credential, when sent, is resolved but never refused).

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `name` | `string` |  |
| `version` | `string` |  |
| `uptime` | `number` |  |
| `status` | `"healthy" \| "degraded" \| "unhealthy"` |  |
| `health` | `object` |  |
| `claude` | `object` (optional) |  |

### config

`GET /config`

Query server running configuration. Optional JSONPath filter.

**Access:** `admin`: an identity with no scopes configured (an unscoped insider session or machine key).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `path` | query | `string` (optional) | JSONPath expression (optional) |

**Response** (JSON), one of:

| Field | Type | Description |
| --- | --- | --- |
| `result` | `unknown[]` |  |
| `count` | `number` |  |

`object`

### configApply

`POST /config/apply`

Apply a config patch to the running server service.

**Access:** `admin`: an identity with no scopes configured (an unscoped insider session or machine key).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `patch` | body | `object` | Config patch to apply |
| `replace` | body | `boolean` (optional) | Replace the whole config instead of merging |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `applied` | `true` |  |
| `config` | `object` |  |
| `warning` | `string` (optional) |  |
| `restartRequired` | `string[]` (optional) | The changed settings that take effect only after a restart, as dotted paths in the config file (such as port): those the server reads only at start and whose value differs from the one it started with. Left out when there are none; everything else is in effect. |

### health

`GET /health`

Liveness check: returns { ok: true }, with no downstream checks.

**Access:** `public`: anyone (a credential, when sent, is resolved but never refused).

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `ok` | `true` |  |

### authStatus

`GET /api/auth/status`

Check current authentication status. Returns whether authenticated, email, insider status, and key metadata. With check (paths, repeated), also your access level on each: read, write, destructive or null, so you know before you try a change.

**Access:** `public`: anyone (a credential, when sent, is resolved but never refused).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `path` | query | `string` (optional) | Path a share credential is verified against (default /). |
| `check` | query | `string[] \| string` (optional) | Paths to say your access level on, at most 50: files and folders, there yet or not (/<root>/<path>), or /runner and /event. The answer is in access. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `authenticated` | `boolean` |  |
| `email` | `string` (optional) |  |
| `picture` | `string` (optional) |  |
| `isInsider` | `boolean` |  |
| `isAdmin` | `boolean` (optional) |  |
| `keyCreatedAt` | `string \| null` (optional) |  |
| `searchEnabled` | `boolean` (optional) |  |
| `via` | `"session" \| "machineKey" \| "loginSeedKey" \| "mcpKey" \| "grant"` (optional) | The credential that identified the caller: session, machineKey, loginSeedKey, mcpKey or grant (an OAuth access token). |
| `client` | `object` (optional) | The app an OAuth grant was given to (via grant only). |
| `permission` | `"read" \| "write" \| "destructive"` (optional) | Permission level: read (see files), write (also create and change files, including overwriting them) or destructive (also delete and move files). |
| `access` | `object[]` (optional) | With check: your access level on each path, in order. |

### sendMagicLink

`POST /api/auth/magic`

Request a sign-in link by email. Always answers with a verification URL, whether or not the email belongs to an insider.

**Access:** `public`: anyone (a credential, when sent, is resolved but never refused).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `email` | body | `string` (optional) | Email address to sign in with. |
| `returnTo` | body | `string` (optional) | Page to open after sign-in (server-relative). |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `verifyUrl` | `string` |  |

### pathKey

`GET /key`

Compute the outsider path key for a path from the machine seed sent in X-API-Key.

**Access:** `machineSeed`: the raw machine seed in the `X-API-Key` header.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `path` | query | `string` | Path to compute the outsider key for. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `path` | `string` |  |
| `key` | `string` |  |

### insiderKey

`GET /insider-key`

Compute the insider key for the machine seed sent in X-API-Key.

**Access:** `machineSeed`: the raw machine seed in the `X-API-Key` header.

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `key` | `string` |  |

### search

`POST /api/search`

Semantic search through jeeves-watcher, grouped by file and filtered to the scopes of the caller.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `query` | body | `string` | Search text. |
| `limit` | body | `integer` (optional) | Files to return (default 20). |
| `filter` | body | `object` (optional) | Qdrant filter, passed to jeeves-watcher. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `results` | `object[]` |  |
| `metadata` | `object` |  |

### searchFacets

`GET /api/search/facets`

Search facets from jeeves-watcher, passed through unchanged.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; also an insider's MCP key (`Authorization: Bearer`).

**Response:** `unknown` (JSON).

### drives

`GET /api/drives`

List available root drives/labels configured on the server.

**Access:** `navigation`: an identity, or a share credential for the path; the path or a non-denied ancestor of an allowed pattern must be in scope; also an insider's MCP key (`Authorization: Bearer`).

Also accepts the share-link query parameters (`k`, `exp`, `d`, `dirs`, `s`); see [Share credentials](#share-credentials).

**Response:** `object[]` (JSON).

### browse

`GET /api/path/*`

Get file or directory metadata. For files: size, mtime, content type, rendered HTML availability. For directories: listing of entries.

**Access:** `navigation`: an identity, or a share credential for the path; the path or a non-denied ancestor of an allowed pattern must be in scope; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path (e.g. "<drive>/path/to/dir") |
| `sort` | query | `"name" \| "size" \| "modified" \| "type"` (optional) | Sort by name, size, modified or type (default name). Folders always come before files. |
| `order` | query | `"asc" \| "desc"` (optional) | Sort order: asc or desc (default asc). |
| `name` | query | `string` (optional) | Keep entries whose name contains this text (case-insensitive). |
| `type` | query | `string` (optional) | Keep only folders ("folders"), only files ("files"), or files with this extension (e.g. "md" or ".md"). |
| `limit` | query | `integer` (optional) | Entries per batch (1-500); absent returns every entry. |
| `cursor` | query | `string` (optional) | The nextCursor of the previous batch, to continue after it. Only valid with the same sort, order and filters. |

Also accepts the share-link query parameters (`k`, `exp`, `d`, `dirs`, `s`); see [Share credentials](#share-credentials).

**Response** (JSON), one of:

| Field | Type | Description |
| --- | --- | --- |
| `type` | `"file"` |  |
| `path` | `string` |  |
| `ext` | `string` |  |
| `size` | `number` |  |
| `mtime` | `string` |  |

| Field | Type | Description |
| --- | --- | --- |
| `path` | `string` |  |
| `entries` | `object[]` |  |
| `breadcrumbs` | `object[]` |  |
| `isInsider` | `boolean` |  |
| `level` | `"read" \| "write" \| "destructive" \| null` (optional) | What the caller may do here: read, write or destructive (each with those before it), or null for a folder they may only pass through. Only sent when a scope of the caller has a level. |
| `nextCursor` | `string` (optional) | Pass as cursor to get the next batch; absent at the end. |
| `total` | `number` (optional) | Entries matching the filters, across every batch. |
| `extensions` | `string[]` (optional) | Extensions present among the files of the folder (sorted). |

### fileContent

`GET /api/file/*`

Get a file with type-specific handling: Markdown, CSV and diagrams rendered to HTML, other text as is, images and binaries by name. `raw=1` skips rendering. `binary=refuse` answers 415 for a file that is not text, `maxBytes` 413 for a larger file (use downloadLink for either), and `links=1` lists where a Markdown document's links lead. For a large file, `startLine` and `lineCount` return only those lines and `find` lists the lines holding a literal text, each with the sha256 of the whole file for fileEdit.

**Access:** `content`: an identity, or a share credential for the path; the path itself must be in scope; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path (e.g. "<drive>/path/to/file.md") |
| `raw` | query | `string` (optional) | 1: return the source without rendering it. |
| `render_diagrams` | query | `string` (optional) | 1: render embedded diagrams into the HTML. |
| `binary` | query | `"refuse"` (optional) | refuse: a file that can't be returned as text answers 415 SERVER_UNSUPPORTED_MEDIA (naming fileImage or downloadLink) instead of type image or binary. |
| `maxBytes` | query | `integer` (optional) | Largest file returned, in bytes; a larger one answers 413 SERVER_TOO_LARGE naming downloadLink. |
| `links` | query | `string` (optional) | 1: a Markdown reply adds links, each link in the document that leads to a path the caller may read, with that path's browse path and page URL. |
| `startLine` | query | `integer` (optional) | First line to return (1-based): content is only those lines, with lineStart, lineEnd and totalLines, never rendered; maxBytes then limits the lines returned, not the file. With find: the first line searched. |
| `lineCount` | query | `integer` (optional) | How many lines to return from startLine (default: to the end of the file; startLine defaults to 1). With find: how many lines to search. |
| `find` | query | `string` (optional) | Literal text to find (case-sensitive, no regular expressions, at most 1000 characters, no line break). The reply has no content: it lists up to 50 matching lines as matches ({ line, column, text, clipped }) with totalMatches and truncated; when truncated, pass nextStartLine back as startLine for the next ones (with lineCount, send lineEnd - nextStartLine + 1 as lineCount, to stay in the same lines). |

Also accepts the share-link query parameters (`k`, `exp`, `d`, `dirs`, `s`); see [Share credentials](#share-credentials).

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `type` | `"markdown" \| "mermaid" \| "plantuml" \| "svg" \| "csv" \| "text" \| "image" \| "binary"` |  |
| `content` | `string` (optional) |  |
| `html` | `string \| null` (optional) |  |
| `headings` | `object[]` (optional) |  |
| `size` | `number` (optional) |  |
| `fileName` | `string` |  |
| `breadcrumbs` | `object[]` |  |
| `isInsider` | `boolean` |  |
| `level` | `"read" \| "write" \| "destructive" \| null` (optional) | What the caller may do here: read, write or destructive (each with those before it), or null for a folder they may only pass through. Only sent when a scope of the caller has a level. |
| `mtime` | `number` (optional) |  |
| `renderAs` | `string` (optional) |  |
| `matchedRules` | `string[]` (optional) |  |
| `title` | `string` (optional) |  |
| `links` | `object[]` (optional) |  |
| `sha256` | `string` (optional) |  |
| `lineStart` | `number` (optional) |  |
| `lineEnd` | `number` (optional) |  |
| `totalLines` | `number` (optional) |  |
| `matches` | `object[]` (optional) |  |
| `totalMatches` | `number` (optional) |  |
| `truncated` | `boolean` (optional) |  |
| `nextStartLine` | `number` (optional) |  |

### fileWrite

`PUT /api/file/*`

Overwrite the content of an existing file. Insider-only; the file must already exist. Send expectedSha256 (the sha256 fileContent returned) to write only over the version you read: a file changed since answers 409 SERVER_CONFLICT and nothing is written. Answers the new sha256. The server's own config file is loaded at once; one that can't be loaded is still written, and config.error says why.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path (e.g. "<drive>/path/to/file.md") |
| `content` | body | `string` | New file content |
| `expectedSha256` | body | `string` (optional) | sha256 of the file as you read it (fileContent): if the file changed since, nothing is written and the answer is 409 SERVER_CONFLICT (read it again, reapply your change, write with the new hash). Required with an MCP key, and from everyone for the config file of the server itself. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `ok` | `true` |  |
| `path` | `string` |  |
| `size` | `number` |  |
| `sha256` | `string` (optional) |  |
| `config` | `object` (optional) | Only when the file is the server's own config and, as written, can't be loaded: the file is written, the running server keeps its settings, and error says why. Repair it before the server restarts. |

### fileEdit

`POST /api/edit-file/*`

Change parts of an existing text file with ordered find-and-replace edits (literal text, no regular expressions), without sending the rest of it: the way to make a partial change, whatever the size of the file. Find the place with fileContent (find), read the lines around it (startLine, lineCount), then send the edits, at most 100 in one call. Each edit must match exactly count times (default 1), or nothing is written and 400 SERVER_INVALID_REQUEST names the edit and the matches found. Send expectedSha256 (the sha256 fileContent returned): a file changed since answers 409 SERVER_CONFLICT. Answers the new sha256 and a unified diff; dryRun answers the diff and writes nothing. The server's own config file is loaded at once; one that can't be loaded is still written, and config.error says why.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path (e.g. "<drive>/path/to/file.md") |
| `edits` | body | `object[]` | Edits, applied in order, each to the text as the earlier ones left it, at most 100 in one call. All are applied or none: if one does not match exactly count times, nothing is written. |
| `expectedSha256` | body | `string` (optional) | sha256 of the file as you read it (fileContent, also with startLine or find): if the file changed since, nothing is written and the answer is 409 SERVER_CONFLICT (read again, then edit with the new hash). Required with an MCP key. |
| `dryRun` | body | `boolean` (optional) | true: write nothing and answer the diff the edits would make. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `path` | `string` |  |
| `size` | `number` |  |
| `sha256` | `string` |  |
| `diff` | `string` |  |
| `diffTruncated` | `boolean` |  |
| `dryRun` | `true` (optional) |  |
| `config` | `object` (optional) | Only when the file is the server's own config and, as written, can't be loaded: the file is written, the running server keeps its settings, and error says why. Repair it before the server restarts. |

### fileMutate

`POST /api/file/*`

Apply a structured mutation to a .md file. Insider-only. Supports: edit-block, delete-block, insert-block, edit-cell, toggle-checkbox.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | File path (must be a .md file) |
| `action` | body | `"edit-block" \| "delete-block" \| "insert-block" \| "edit-cell" \| "toggle-checkbox"` | Mutation action to perform |
| `startLine` | body | `integer` (optional) | Start line (1-based) for edit-block/delete-block |
| `endLine` | body | `integer` (optional) | End line (1-based) for edit-block/delete-block |
| `content` | body | `string` (optional) | Content for edit-block, insert-block, or edit-cell |
| `atLine` | body | `integer` (optional) | Target line (1-based) for insert-block |
| `position` | body | `"before" \| "after"` (optional) | Insert position for insert-block |
| `context` | body | `string` (optional) | Optional context for insert-block (e.g. "table-row") |
| `line` | body | `integer` (optional) | Line number (1-based) for edit-cell |
| `col` | body | `integer` (optional) | Column index (0-based) for edit-cell |
| `expected` | body | `string` (optional) | Text of the addressed lines as last read (edit-block, delete-block: startLine..endLine; insert-block: atLine; edit-cell: line; toggle-checkbox: the line of the checkbox, ticked or not); if the file changed there, 409 SERVER_CONFLICT and nothing is written |
| `index` | body | `integer` (optional) | Checkbox index (0-based) for toggle-checkbox |
| `checked` | body | `boolean` (optional) | Desired checked state for toggle-checkbox |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `ok` | `true` |  |
| `previousSha256` | `string` (optional) |  |
| `sha256` | `string` (optional) |  |

### raw

`GET /api/raw/*`

Download a file as is, with its own content type. `download=1` always sends it as an attachment.

**Access:** `content`: an identity, or a share credential for the path; the path itself must be in scope; also an insider's MCP key (`Authorization: Bearer`, or `X-Jeeves-Event-Key` when the request has no other credential).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path (e.g. "<drive>/path/to/file.md") |
| `download` | query | `string` (optional) | 1 (or true): send Content-Disposition: attachment for any file type. |

Also accepts the share-link query parameters (`k`, `exp`, `d`, `dirs`, `s`); see [Share credentials](#share-credentials).

**Response:** `application/octet-stream` bytes.

### export

`GET /api/export/*`

Export a Markdown document as PDF or DOCX, or a directory as a ZIP or Tar archive (archives for insiders only).

**Access:** `content`: an identity, or a share credential for the path; the path itself must be in scope; also an insider's MCP key (`Authorization: Bearer`, or `X-Jeeves-Event-Key` when the request has no other credential).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path (e.g. "<drive>/path/to/file.md") |
| `format` | query | `"pdf" \| "docx" \| "zip" \| "tar"` (optional) | pdf (default) or docx for Markdown documents; zip or tar for directories. |

Also accepts the share-link query parameters (`k`, `exp`, `d`, `dirs`, `s`); see [Share credentials](#share-credentials).

**Response:** `application/octet-stream` bytes.

### exportCacheClear

`DELETE /api/export-cache/*`

Clear the export and diagram caches for a given path.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path to clear caches for |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `cleared` | `object` |  |

### exportMermaid

`GET /api/mermaid-export/*`

Export a Mermaid diagram file as SVG, PNG or PDF.

**Access:** `content`: an identity, or a share credential for the path; the path itself must be in scope; also an insider's MCP key (`Authorization: Bearer`, or `X-Jeeves-Event-Key` when the request has no other credential).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path (e.g. "<drive>/path/to/file.md") |
| `format` | query | `string` (optional) | svg (default), png or pdf; any other format answers 400 SERVER_EXPORT_UNSUPPORTED. |

Also accepts the share-link query parameters (`k`, `exp`, `d`, `dirs`, `s`); see [Share credentials](#share-credentials).

**Response:** `application/octet-stream` bytes.

### exportPlantUml

`GET /api/plantuml-export/*`

Export a PlantUML diagram file as SVG or PNG, or with a local PlantUML jar also PDF or EPS.

**Access:** `content`: an identity, or a share credential for the path; the path itself must be in scope; also an insider's MCP key (`Authorization: Bearer`, or `X-Jeeves-Event-Key` when the request has no other credential).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path (e.g. "<drive>/path/to/file.md") |
| `format` | query | `string` (optional) | svg (default) or png; pdf and eps too with a local PlantUML jar. A format this host cannot produce answers 400 SERVER_EXPORT_UNSUPPORTED; linkInfo lists the formats it can. |

Also accepts the share-link query parameters (`k`, `exp`, `d`, `dirs`, `s`); see [Share credentials](#share-credentials).

**Response:** `application/octet-stream` bytes.

### linkInfo

`GET /api/link-info/*`

Query available link types for a path (exists, page URL, raw URL, export links for PDF/DOCX/SVG/PNG).

**Access:** `navigation`: an identity, or a share credential for the path; the path or a non-denied ancestor of an allowed pattern must be in scope; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path (e.g. "<drive>/path/to/file.md") |

Also accepts the share-link query parameters (`k`, `exp`, `d`, `dirs`, `s`); see [Share credentials](#share-credentials).

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `exists` | `boolean` |  |
| `isDirectory` | `boolean` (optional) |  |
| `pageUrl` | `string` (optional) |  |
| `rawUrl` | `string \| null` (optional) |  |
| `downloadUrl` | `string \| null` (optional) |  |
| `exportLinks` | `object[]` (optional) |  |

### diagram

`GET /api/diagram/:type/:hash`

Get a diagram embedded in a rendered document, as SVG, by its type and cache key.

**Access:** `public`: anyone (a credential, when sent, is resolved but never refused).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `type` | path | `"mermaid" \| "plantuml"` | Diagram type. |
| `hash` | path | `string` | The diagram's cache key (64 hex characters), as the rendered document names it, optionally with .svg. |

**Response:** `image/svg+xml` bytes.

### renderDiagram

`POST /api/render-diagram`

Render a Mermaid or PlantUML diagram from a file (path) or from source text, as PNG (default) or SVG. PlantUML renders on the local jar only: URL and standard-library includes work, local file includes do not, and a source PlantUML refuses (such an include, a syntax error) is an error carrying the message PlantUML gives. Source size and render time are limited, and an output over the image cap is refused.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `type` | body | `"mermaid" \| "plantuml"` | Diagram language. |
| `path` | body | `string` (optional) | Browse path of a file holding the diagram source (e.g. /j/docs/flow.puml). Send exactly one of path and source. |
| `source` | body | `string` (optional) | Diagram source text. Send exactly one of path and source. |
| `format` | body | `"svg" \| "png"` (optional) | png (default): an image; svg: the SVG document. |

**Response:** `image/*` bytes.

### publicContent

`GET /api/public-content/:slug`

Get one of the public pages of the server (readme, privacy, terms, and mcp-for-users: the guide of the Connect page) rendered as Markdown.

**Access:** `public`: anyone (a credential, when sent, is resolved but never refused).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `slug` | path | `string` | Page: readme, privacy, terms or mcp-for-users. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `type` | `"markdown" \| "mermaid" \| "plantuml" \| "svg" \| "csv" \| "text" \| "image" \| "binary"` |  |
| `content` | `string` (optional) |  |
| `html` | `string \| null` (optional) |  |
| `headings` | `object[]` (optional) |  |
| `size` | `number` (optional) |  |
| `fileName` | `string` |  |
| `breadcrumbs` | `object[]` |  |
| `isInsider` | `boolean` |  |
| `level` | `"read" \| "write" \| "destructive" \| null` (optional) | What the caller may do here: read, write or destructive (each with those before it), or null for a folder they may only pass through. Only sent when a scope of the caller has a level. |
| `mtime` | `number` (optional) |  |
| `renderAs` | `string` (optional) |  |
| `matchedRules` | `string[]` (optional) |  |
| `title` | `string` (optional) |  |
| `links` | `object[]` (optional) |  |
| `sha256` | `string` (optional) |  |
| `lineStart` | `number` (optional) |  |
| `lineEnd` | `number` (optional) |  |
| `totalLines` | `number` (optional) |  |
| `matches` | `object[]` (optional) |  |
| `totalMatches` | `number` (optional) |  |
| `truncated` | `boolean` (optional) |  |
| `nextStartLine` | `number` (optional) |  |

### fileImage

`GET /api/image/*`

Get an image (PNG, JPEG, GIF or WebP) as an image, with its real type, up to mcp.maxImageBytes (default 5 MiB; larger answers 413 SERVER_TOO_LARGE). Any other file answers 415 SERVER_UNSUPPORTED_MEDIA: use downloadLink.

**Access:** `content`: an identity, or a share credential for the path; the path itself must be in scope; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path (e.g. "<drive>/path/to/file.md") |

Also accepts the share-link query parameters (`k`, `exp`, `d`, `dirs`, `s`); see [Share credentials](#share-credentials).

**Response:** `image/*` bytes.

### downloadLink

`GET /api/download-link/*`

Get an expiring download link, signed for you and limited to your scopes: an absolute URL that anyone holding it can fetch, with no key, until it expires (files.downloadLinkTtlMinutes, default 60 minutes). Fetch it with curl, or give it to the user. Without format it downloads one file as it is; format pdf or docx downloads a Markdown document rendered, zip or tar a folder, svg, png, pdf or eps a diagram. The export is made when the link is fetched, so one link gives the latest version until it expires. It works for that path and format alone.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path (e.g. "<drive>/path/to/file.md") |
| `format` | query | `"pdf" \| "docx" \| "zip" \| "tar" \| "svg" \| "png" \| "eps"` (optional) | Link this export instead of the file as it is: pdf or docx for a Markdown document; zip or tar for a folder; svg, png, pdf or eps for a diagram file (linkInfo lists what a path has). One of these that the path lacks answers 400 SERVER_EXPORT_UNSUPPORTED naming those it has. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `url` | `string` |  |
| `exp` | `string` |  |

### guide

`GET /api/guide`

The server's guide for agents (Markdown): how to find, read, edit, create, organise and download files, paths, access and errors. Read it before your first file operation.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; also an insider's MCP key (`Authorization: Bearer`).

**Response:** `text/markdown` bytes.

### fileCreate

`POST /api/create-file/*`

Create a new file, empty or with text (content) or small base64 bytes (contentBase64). Never overwrites: an existing path answers 409 SERVER_CONFLICT. Answers the new browse path, size and sha256.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path of the new file or folder (e.g. "<drive>/path/to/new.md"); its folder must exist. |
| `content` | body | `string` (optional) | Text of the new file (UTF-8). Send at most one of content and contentBase64; without either the file is empty. |
| `contentBase64` | body | `string` (optional) | Bytes of the new file, base64-encoded, up to files.createBase64MaxBytes decoded (default 1 MiB). Send at most one of content and contentBase64. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `created` | `string` |  |
| `size` | `number` |  |
| `sha256` | `string` |  |

### fileUpload

`PUT /api/upload/*`

Upload a file: the request body is its bytes as they are (Content-Type application/octet-stream, or none), up to files.uploadMaxMb (default 50 MiB). Without replace it makes a new file and never overwrites: an existing path answers 409 SERVER_CONFLICT. With replace=1 it replaces an existing file, only over the version named by If-Match: <sha256> (or expectedSha256): without it 400, a file changed since 409, nothing written either way. Authenticate with your key, or PUT to a URL from uploadLink with no key (curl -T <file> <url>). Answers the browse path and size, and for a replace the new sha256.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path of the new file or folder (e.g. "<drive>/path/to/new.md"); its folder must exist. |
| `replace` | query | `string` (optional) | 1: replace the existing file at the path with the body, only over the version named by If-Match: <sha256> or expectedSha256 (required; without it 400, stale 409, nothing written). Without replace=1 an existing path is 409. |
| `expectedSha256` | query | `string` (optional) | With replace=1: sha256 of the file being replaced (64 hex digits), as If-Match would send it. Part of an upload link for replace. Ignored without replace=1. |
| (raw bytes) | body | `application/octet-stream` | The request body, as it is. |

**Response** (JSON), one of:

| Field | Type | Description |
| --- | --- | --- |
| `created` | `string` |  |
| `size` | `number` |  |

| Field | Type | Description |
| --- | --- | --- |
| `replaced` | `string` |  |
| `size` | `number` |  |
| `sha256` | `string` |  |
| `config` | `object` (optional) | Only when the file is the server's own config and, as written, can't be loaded: the file is written, the running server keeps its settings, and error says why. Repair it before the server restarts. |

### uploadLink

`POST /api/upload-link/*`

Get an expiring signed URL that uploads one file to this path with no key: run curl -T <file> <url> where the file is (a command line that can reach the server). mode create makes a new file (an existing path answers 409 now); mode replace replaces the existing file, only while it still holds the version named by expectedSha256 (left out: the version it holds now; a file changed since answers 409). Each link works once, until it expires (files.uploadLinkTtlMinutes, default 15 minutes); it is checked against your scopes again when used. Use it for binary files and files too large to send in a tool call.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path the link uploads to (e.g. "<drive>/path/to/file.bin"): a new file for create, the existing file for replace. |
| `mode` | body | `"create" \| "replace"` | create: the link makes a new file (the path must not exist: 409). replace: the link replaces the existing file (missing: 404) only while it still holds the version the link names. |
| `expectedSha256` | body | `string` (optional) | replace only: sha256 of the version to replace (fileContent returns it); a file changed since answers 409 now. Left out, the link names the version the file holds now. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `url` | `string` |  |
| `exp` | `string` |  |
| `mode` | `"create" \| "replace"` |  |
| `expectedSha256` | `string` (optional) |  |

### directoryCreate

`POST /api/create-directory/*`

Create a new folder; its parent folder must exist. Never overwrites: an existing path answers 409 SERVER_CONFLICT.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path of the new file or folder (e.g. "<drive>/path/to/new.md"); its folder must exist. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `created` | `string` |  |

### pathDelete

`POST /api/delete/*`

Delete a file, or a folder and everything in it. Destructive and may not be recoverable: ask the user first, then call with userConfirmed: true; without it nothing is deleted and the call fails with 428, saying what would go. dryRun: true answers the preview.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path of the file or folder (e.g. "<drive>/path/to/item"). |
| `userConfirmed` | body | `boolean` (optional) | true only after the user agreed to this exact operation: ask the user first. Without it nothing changes and the call fails with 428 SERVER_CONFIRMATION_REQUIRED, whose message says what would happen. |
| `dryRun` | body | `boolean` (optional) | true: change nothing and answer the preview (paths, entries, bytes, crossDrive). Wins over userConfirmed. |

**Response** (JSON), one of:

| Field | Type | Description |
| --- | --- | --- |
| `deleted` | `number` |  |
| `paths` | `string[]` |  |

| Field | Type | Description |
| --- | --- | --- |
| `dryRun` | `true` |  |
| `paths` | `string[]` |  |
| `entries` | `number` |  |
| `bytes` | `number` |  |
| `crossDrive` | `boolean` |  |

### pathCopy

`POST /api/copy/*`

Copy a file or folder into a destination folder, keeping its name or taking a new one. Never overwrites (409 SERVER_CONFLICT); the copy appears complete or not at all. dryRun: true answers the preview.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path of the file or folder (e.g. "<drive>/path/to/item"). |
| `destination` | body | `string` | Browse path of the destination folder (e.g. "<drive>/path/to"). |
| `name` | body | `string` (optional) | Name in the destination folder; default: the source name. |
| `dryRun` | body | `boolean` (optional) | true: change nothing and answer the preview (paths, entries, bytes, crossDrive). Wins over userConfirmed. |

**Response** (JSON), one of:

| Field | Type | Description |
| --- | --- | --- |
| `copied` | `number` |  |
| `from` | `string` |  |
| `to` | `string` |  |

| Field | Type | Description |
| --- | --- | --- |
| `dryRun` | `true` |  |
| `paths` | `string[]` |  |
| `entries` | `number` |  |
| `bytes` | `number` |  |
| `crossDrive` | `boolean` |  |

### pathMove

`POST /api/move/*`

Move a file or folder into a destination folder, keeping its name or taking a new one. Destructive (share links to the old path stop working): ask the user first, then call with userConfirmed: true; without it nothing moves and the call fails with 428. Never overwrites (409). dryRun: true answers the preview.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path of the file or folder (e.g. "<drive>/path/to/item"). |
| `destination` | body | `string` | Browse path of the destination folder (e.g. "<drive>/path/to"). |
| `name` | body | `string` (optional) | Name in the destination folder; default: the source name. |
| `userConfirmed` | body | `boolean` (optional) | true only after the user agreed to this exact operation: ask the user first. Without it nothing changes and the call fails with 428 SERVER_CONFIRMATION_REQUIRED, whose message says what would happen. |
| `dryRun` | body | `boolean` (optional) | true: change nothing and answer the preview (paths, entries, bytes, crossDrive). Wins over userConfirmed. |

**Response** (JSON), one of:

| Field | Type | Description |
| --- | --- | --- |
| `moved` | `number` |  |
| `from` | `string` |  |
| `to` | `string` |  |

| Field | Type | Description |
| --- | --- | --- |
| `dryRun` | `true` |  |
| `paths` | `string[]` |  |
| `entries` | `number` |  |
| `bytes` | `number` |  |
| `crossDrive` | `boolean` |  |

### pathRename

`POST /api/rename/*`

Rename a file or folder in its folder. Destructive (share links to the old path stop working): ask the user first, then call with userConfirmed: true; without it nothing is renamed and the call fails with 428. Never overwrites (409). dryRun: true answers the preview.

**Access:** `content+insider`: an identity (session or insider/machine key) whose scopes cover the path; share credentials are refused; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `*` | path | `string` | Browse path of the file or folder (e.g. "<drive>/path/to/item"). |
| `name` | body | `string` | New name, in the same folder. |
| `userConfirmed` | body | `boolean` (optional) | true only after the user agreed to this exact operation: ask the user first. Without it nothing changes and the call fails with 428 SERVER_CONFIRMATION_REQUIRED, whose message says what would happen. |
| `dryRun` | body | `boolean` (optional) | true: change nothing and answer the preview (paths, entries, bytes, crossDrive). Wins over userConfirmed. |

**Response** (JSON), one of:

| Field | Type | Description |
| --- | --- | --- |
| `renamed` | `number` |  |
| `from` | `string` |  |
| `to` | `string` |  |

| Field | Type | Description |
| --- | --- | --- |
| `dryRun` | `true` |  |
| `paths` | `string[]` |  |
| `entries` | `number` |  |
| `bytes` | `number` |  |
| `crossDrive` | `boolean` |  |

### share

`POST /api/share`

Sign a share link for a path: a path key, optionally expiring, or a deep share (`depth`, `dirs`). The response reports whether the path is a directory.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `path` | body | `string` | Path to share (/<root>/<path>). |
| `expiry` | body | `string` (optional) | Expiry (Unix milliseconds); omit for no expiry. |
| `depth` | body | `integer` (optional) | Deep share depth. |
| `dirs` | body | `boolean` (optional) | Deep share: directories below the path may be opened. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `url` | `string` |  |
| `path` | `string` |  |
| `exp` | `string \| null` |  |
| `depth` | `number` |  |
| `dirs` | `boolean` |  |
| `isDirectory` | `boolean` |  |

### shareFor

`POST /api/util/share-for`

Sign a share link for a path aimed at named insiders: an insider link when every recipient is an insider with access, else an outsider share checked against the outsider policy.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; also the insider-seed insider key.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `path` | body | `string` | Path to share (/<root>/<path>). |
| `insiders` | body | `string[]` | Recipients: insider emails; anyone else is an outsider. |
| `depth` | body | `integer` (optional) | Deep share depth. |
| `dirs` | body | `boolean` (optional) | Deep share: directories below the path may be opened. |
| `enforceOutsiderPolicy` | body | `boolean` (optional) | false: sign even where the outsider policy denies. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `url` | `string \| null` |  |
| `type` | `"insider" \| "outsider-share" \| "blocked" \| "policy-denied"` |  |
| `reason` | `string` (optional) |  |
| `blocked` | `string[]` (optional) |  |
| `warning` | `string` (optional) |  |

### contentLink

`GET /api/content-link/:file`

Pre-computed share link for one of the pinned content pages of the server (privacy, terms).

**Access:** `public`: anyone (a credential, when sent, is resolved but never refused).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `file` | path | `string` | Content page: privacy or terms. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `url` | `string` |  |

### readmeLink

`GET /api/readme-link`

Pre-computed share link for the README of the server.

**Access:** `public`: anyone (a credential, when sent, is resolved but never refused).

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `url` | `string` |  |

### resolvePath

`GET /api/resolve-path`

Convert an absolute filesystem path to a server browse path and optional public URL.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `fsPath` | query | `string` | Absolute filesystem path to resolve |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `browsePath` | `string` |  |
| `browseUrl` | `string` |  |
| `publicUrl` | `string` (optional) |  |

### rotateKey

`POST /api/rotate-key`

Rotate the key of the calling insider. The old insider key and every outsider link the insider signed stop working.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; also the insider-seed insider key.

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `ok` | `true` |  |
| `keyCreatedAt` | `string` |  |
| `invalidates` | `"insiderKey" \| "outsiderLinks"[]` |  |

### receiveEvent

`POST /event`

Event gateway webhook receiver: matches a JSON object against the configured event schemas and queues the matching command. A webhook signs with k; an insider sends their MCP key in X-Jeeves-Event-Key instead, which reaches only insider routes and stamps the insider on the event; the Claude plugin sends a transcript with a pass in X-Jeeves-Transcript-Pass, which files that one session. With a pass the answer also says where sharing stands (sharing), and at times brings a new pass.

**Access:** `eventKey`: a machine key valid for `/event`, as `k`.

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `matched` | `string \| null` |  |
| `sharing` | `"on" \| "off" \| "ask" \| "wait" \| "denied"` (optional) |  |
| `pass` | `object` (optional) |  |

### listEvents

`GET /api/events`

Recent event log entries, newest first: webhook bodies and command results, and the server operation and incident entries (`kind`: key rotations, file operations, export errors, queue incidents). Insiders with no scopes configured; limit capped at 100.

**Access:** `admin`: an identity with no scopes configured (an unscoped insider session or machine key).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `limit` | query | `string` (optional) | Entries to return (default 20, at most 100). |

**Response:** `object[]` (JSON).

### eventLink

`POST /api/event-link`

Sign an event gateway webhook URL (/event?k=...) with the calling admin's own key, optionally expiring. Rotating that key invalidates it. Insiders with no scopes configured.

**Access:** `admin`: an identity with no scopes configured (an unscoped insider session or machine key).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `expiry` | body | `string` (optional) | Expiry (Unix milliseconds); omit for no expiry. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `url` | `string` |  |
| `exp` | `string \| null` |  |

### record

`POST /api/record`

File a record of what a working session settled: what was decided, rejected and checked, with an optional Markdown body (at most 64 KiB). It goes to this instance's insider event routes as you, stamped with when the server first saw its recordId; send the same recordId on a retry and the record keeps that time. Needs the write permission, through an MCP key or a connected app. Answers the route that took it (null: none did), the recordId and receivedAt.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `recordId` | body | `string` | A UUID you mint for this record; send the same one on a retry. |
| `thread` | body | `string` | The session id, or an id you mint for a chat. |
| `title` | body | `string` | What was settled, in a line. |
| `decided` | body | `string[]` | What was decided. |
| `rejected` | body | `string[]` | What was considered and rejected. |
| `checked` | body | `string[]` | What was checked, and holds. |
| `body` | body | `string` (optional) | Markdown: the reasoning, at most 64 KiB. |
| `project` | body | `string` (optional) | The project, if any. |
| `cwd` | body | `string` (optional) | The working folder, if any. |
| `client` | body | `object` | The client filing it: its name and version. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `matched` | `string \| null` |  |
| `recordId` | `string` |  |
| `receivedAt` | `string` |  |

### sharing

`POST /api/transcript-sharing`

Ask or set whether Claude session transcripts are kept on this instance, for the person signed in. Without set it only answers where the session stands: on, off, ask (the user has to choose: ask them), wait (the session that started it has no answer yet) or denied (not offered here). With set it changes the session's, the project's or the person's own setting; turning it on needs the user's yes and userConfirmed: true, else 428. When tell is true, tell the user where sharing stands. The ticket is for the Claude plugin's hooks alone. Any permission level may call it.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `session` | body | `string` (optional) | The session's id, as the plugin's start note gives it. Leave it out only to set a project or the person. |
| `project` | body | `string` (optional) | In a claude.ai project its id (from the envelope of the session's first message); elsewhere the name the start note gives. |
| `parent` | body | `string` (optional) | The parent session's id, when this session's first message has a parent line. |
| `set` | body | `object` (optional) | What to change; leave it out to only ask. level session or project takes on or off; level person also takes ask. |
| `userConfirmed` | body | `boolean` (optional) | True once the user said yes. Needed to turn sharing on; never set it without asking them. |
| `unattended` | body | `boolean` (optional) | True when nobody watches this session (the start note says so): then nothing has to be told, and the user is told in a later session. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `instance` | `string` |  |
| `publicUrl` | `string` |  |
| `sharing` | `"on" \| "off" \| "ask" \| "wait" \| "denied"` |  |
| `level` | `"session" \| "parent" \| "project" \| "person" \| null` |  |
| `tell` | `boolean` |  |
| `ticket` | `string` (optional) |  |

### transcriptSetting

`PUT /api/transcript-setting`

Change the calling insider's own setting for keeping their Claude transcripts here (always, never, or ask in each new session), or clear the setting of one of their projects or sessions, which then follows the next one that applies. Where they may not send transcripts, turning it on changes nothing. Answers all their settings. Browser sessions only; never cached.

**Access:** `insider`: a browser session only (the `jeeves_session` cookie); every other identity is refused.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `set` | body | `object` |  |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `sharing` | `"on" \| "off" \| "ask" \| "denied"` | The person's own setting: on (always), off (never), ask (in each new session), or denied where they may not send transcripts or this instance files none. |
| `projects` | `object[]` |  |
| `sessions` | `object[]` |  |

### transcriptPass

`POST /api/transcript-pass`

Trade the ticket from sharing's answer, once and within ten minutes, for a pass: seven days of sending that one session's transcript to /event, in X-Jeeves-Transcript-Pass. It ends earlier when the connection it came from does. For the Claude plugin's hooks.

**Access:** `public`: anyone (a credential, when sent, is resolved but never refused).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `ticket` | body | `string` | The ticket from sharing's answer. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `pass` | `string` |  |
| `expiresAt` | `string` |  |

### transcript

`POST /api/transcript`

Send what was said in a conversation the user chose to save here, where the Claude plugin's hooks can't: in a claude.ai project's main chat whose network shuts them off, and anywhere once they failed. Call it only when a note of the Claude plugin asks you to at the end of a turn, with what the file it names holds. It files the messages under the person signed in, or says why nothing was stored. To file your own summary use record. Any permission level may call it.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `part` | body | `string` (optional) | The file's part. |
| `session` | body | `string` | The session's id, as the file gives it. |
| `project` | body | `string` (optional) | The claude.ai project's id, as the file gives it. |
| `cwd` | body | `string` (optional) | The session's folder, from the file. |
| `messages` | body | `object[]` | The file's messages, in order. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `stored` | `boolean` |  |
| `sharing` | `"on" \| "off" \| "ask" \| "wait" \| "denied"` |  |
| `message` | `string` (optional) | Present when nothing was stored: why, and what to do. |

### oauthStart

`POST /api/oauth/start`

Start an OAuth2 authorization code flow; returns the URL to open in a browser.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; never a machine key with scopes.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `provider` | body | `string` | Provider name. |
| `account` | body | `string` | Account name. |
| `authUrl` | body | `string` (optional) | Authorization endpoint URL. |
| `tokenUrl` | body | `string` (optional) | Token endpoint URL. |
| `clientId` | body | `string` | OAuth client id. |
| `clientSecret` | body | `string` | OAuth client secret. |
| `scopes` | body | `string[]` (optional) | Scopes to request. |
| `pkce` | body | `boolean` (optional) | Use PKCE. |
| `origin` | body | `string` (optional) | Origin for the redirect URI (default: the public URL). |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `authUrl` | `string` |  |
| `state` | `string` |  |

### oauthStatus

`GET /api/oauth/status`

Check whether valid OAuth2 credentials exist for a provider/account.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; never a machine key with scopes.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `provider` | query | `string` | Provider name. |
| `account` | query | `string` | Account name. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `exists` | `boolean` |  |
| `expired` | `boolean` |  |
| `provider` | `string` |  |
| `account` | `string` |  |

### oauthToken

`GET /api/oauth/token`

Get a valid access token for a provider/account, refreshing it when expired (or when refresh=true), with the provider's extra token fields.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; never a machine key with scopes.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `provider` | query | `string` | Provider name. |
| `account` | query | `string` | Account name. |
| `refresh` | query | `"0" \| "1" \| "true" \| "false"` (optional) | true (or 1) to refresh now, expired or not, e.g. after the provider answered 401; needs a stored refresh token. false (or 0), or leaving it out, refreshes only an expired token |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `access_token` | `string` |  |
| `token_type` | `string` |  |
| `expires_in_seconds` | `number \| null` |  |
| `extra` | `object` (optional) | The provider's other token-response fields (e.g. Salesforce instance_url), when it sent any |

### runnerListJobs

`GET /api/runner/jobs`

List the jeeves-runner jobs (runner GET /jobs).

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; never a machine key with scopes.

**Response:** `unknown` (JSON).

### runnerGetJob

`GET /api/runner/jobs/:id`

One jeeves-runner job (runner GET /jobs/:id).

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; never a machine key with scopes.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `id` | path | `string` | Runner job ID: not `.` or `..`, no `/` or `\`, and no control characters. |

**Response:** `unknown` (JSON).

### runnerListRuns

`GET /api/runner/jobs/:id/runs`

A jeeves-runner job's recent runs (runner GET /jobs/:id/runs).

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; never a machine key with scopes.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `id` | path | `string` | Runner job ID: not `.` or `..`, no `/` or `\`, and no control characters. |
| `limit` | query | `string` (optional) | Maximum number of runs (default 20). |

**Response:** `unknown` (JSON).

### runnerRunJob

`POST /api/runner/jobs/:id/run`

Run a jeeves-runner job now (runner POST /jobs/:id/run).

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; never a machine key with scopes.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `id` | path | `string` | Runner job ID: not `.` or `..`, no `/` or `\`, and no control characters. |

**Response:** `unknown` (JSON).

### runnerEnableJob

`PATCH /api/runner/jobs/:id/enable`

Enable a jeeves-runner job (runner PATCH /jobs/:id/enable).

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; never a machine key with scopes.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `id` | path | `string` | Runner job ID: not `.` or `..`, no `/` or `\`, and no control characters. |

**Response:** `unknown` (JSON).

### runnerDisableJob

`PATCH /api/runner/jobs/:id/disable`

Disable a jeeves-runner job (runner PATCH /jobs/:id/disable).

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; never a machine key with scopes.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `id` | path | `string` | Runner job ID: not `.` or `..`, no `/` or `\`, and no control characters. |

**Response:** `unknown` (JSON).

### runnerStatus

`GET /api/runner/status`

jeeves-runner status (runner GET /status).

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; never a machine key with scopes.

**Response:** `unknown` (JSON).

### systemStatus

`GET /api/system-status`

The health of every part of this Jeeves instance (server, watcher, Qdrant, runner, meta, OpenClaw gateway): state, version and problems. Insiders with no scopes configured.

**Access:** `admin`: an identity with no scopes configured (an unscoped insider session or machine key).

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `checkedAt` | `string` |  |
| `components` | `object[]` |  |

### revokeSessions

`POST /api/revoke-sessions`

End every browser session of the calling insider and rotate their MCP key, keeping the calling browser signed in with a fresh session cookie. Target all (insiders with no scopes configured, confirmed with the host name of the instance) ends every insider session and rotates every existing MCP key. Share links and machine keys are untouched. Browser sessions only.

**Access:** `insider`: a browser session only (the `jeeves_session` cookie); every other identity is refused.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `target` | body | `"self" \| "all"` | self: the calling insider's sessions and MCP key; all: every insider's sessions and every existing MCP key (unscoped insiders only). |
| `confirmHost` | body | `string` (optional) | Required for target all: the host name of the public URL of this instance, typed by the user as confirmation. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `target` | `"self" \| "all"` | self: the calling insider's sessions and MCP key; all: every insider's sessions and every existing MCP key (unscoped insiders only). |
| `revokedAt` | `string` | The cut-off written (ISO time): sessions issued before it are refused. |

### mcpKey

`GET /api/mcp-key`

The MCP key of the calling insider (or null before it is created), when it was created, and the public URL of the MCP endpoint. Browser sessions only; never cached.

**Access:** `insider`: a browser session only (the `jeeves_session` cookie); every other identity is refused.

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `key` | `string \| null` | The MCP key of the calling insider (send as Authorization: Bearer), or null when none has been created. |
| `createdAt` | `string \| null` | When the key was created or last rotated (ISO time), or null. |
| `url` | `string \| null` | The public URL of the MCP endpoint (public origin + /mcp), or null when this instance knows no public origin. |

### mcpKeyCreate

`POST /api/mcp-key`

Create the MCP key of the calling insider on first use, or return the existing one. Browser sessions only; never cached.

**Access:** `insider`: a browser session only (the `jeeves_session` cookie); every other identity is refused.

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `key` | `string` | The MCP key of the calling insider (send as Authorization: Bearer). |
| `createdAt` | `string` | When the key was created or last rotated (ISO time). |
| `url` | `string \| null` | The public URL of the MCP endpoint (public origin + /mcp), or null when this instance knows no public origin. |

### mcpKeyRotate

`POST /api/mcp-key/rotate`

Rotate the MCP key of the calling insider: every MCP client using the old key stops working until it is given the new one. Sessions, the share key and share links are untouched. Browser sessions only; never cached.

**Access:** `insider`: a browser session only (the `jeeves_session` cookie); every other identity is refused.

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `key` | `string` | The MCP key of the calling insider (send as Authorization: Bearer). |
| `createdAt` | `string` | When the key was created or last rotated (ISO time). |
| `url` | `string \| null` | The public URL of the MCP endpoint (public origin + /mcp), or null when this instance knows no public origin. |

### grants

`GET /api/grants`

The calling insider's connected apps: the OAuth grants they allowed that still count (none idle past its expiry or ended by a session cut-off), each with its client, resource, permission level, when it was connected and last refreshed, and when it expires unless the app refreshes. An empty list when this instance's authorization server is off. Browser sessions only.

**Access:** `insider`: a browser session only (the `jeeves_session` cookie); every other identity is refused.

**Response:** `object[]` (JSON).

### grantRevoke

`DELETE /api/grants/:id`

Disconnect one of the calling insider's apps: its grant ends at once, with its tokens. 404 for an unknown id, another insider's grant, or when this instance's authorization server is off. Browser sessions only.

**Access:** `insider`: a browser session only (the `jeeves_session` cookie); every other identity is refused.

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `id` | path | `string` | The id of the grant to revoke. |

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Grant id (22 base64url characters). |

### claudeMarketplace

`GET /claude/marketplace.json`

The instance's Claude Code marketplace: its plugin and jeeves-skills, each a version-named zip with its sha256. 404 while the instance serves no plugin.

**Access:** `public`: anyone (a credential, when sent, is resolved but never refused).

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `name` | `string` |  |
| `description` | `string` |  |
| `owner` | `object` |  |
| `plugins` | `object[]` |  |

### claudeArchive

`GET /claude/:file`

A plugin zip the marketplace names, served immutable; the previous build stays served for a day after a new one. 404 for any other name.

**Access:** `public`: anyone (a credential, when sent, is resolved but never refused).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `file` | path | `string` | A zip the marketplace names: jeeves-<instance>-<version>.zip or jeeves-skills-<version>.zip. |

**Response:** `application/zip` bytes.

### claudeDashboard

`GET /api/claude`

What the Connect page shows the calling insider about Claude: the plugins this instance serves with both zip URLs, the last generation error (or why no plugin is served), and their own transcripts: their folder under claude.transcriptRoot, when their newest claude-transcript event ran, and their settings for keeping them; for a caller with access to /jeeves-tools, also jeeves-admin and jeeves-tools with the addresses of both files; for an admin, also the ignored settings the config file still holds. Browser sessions only; never cached.

**Access:** `insider`: a browser session only (the `jeeves_session` cookie); every other identity is refused.

**Response** (JSON):

| Field | Type | Description |
| --- | --- | --- |
| `served` | `object \| null` | The plugins served now, with both zip URLs, or null while this instance serves no plugin. |
| `error` | `object \| null` | Why the last generation failed (the last good build stays served), or why no plugin is served; null when the last build succeeded. |
| `admin` | `object` (optional) | jeeves-admin and the jeeves-tools it carries. Only for a caller whose scopes allow /jeeves-tools, and only while the instance offers them or, for an admin, can't. |
| `transcripts` | `object` | The calling insider's Claude transcripts: their folder, when their newest transcript event ran, and whether filing it failed. |
| `transcriptSharing` | `object \| null` | The calling insider's settings for keeping their Claude transcripts here, which transcriptSetting changes, or null when the file that holds them can't be read. |
| `deprecatedSettings` | `object[]` (optional) | The settings this server's config file still holds that are ignored, each with the reason; only for an admin, and only when there are any. |
| `configError` | `object` (optional) | Why this server's config file, as it is now, can't be loaded: the running server keeps its earlier settings, and wouldn't start again. Only for an admin, and only while it is so. |

### toolsDownload

`GET /jeeves-tools/:file`

Download jeeves-tools (an npm package file) or jeeves-admin (the Claude plugin that carries it), for a caller whose scopes allow /jeeves-tools: a browser session, a machine key (as k, or as a bearer token on this route only), an MCP key, a connected app, or a link, which downloadLink makes from the same path (jeeves-tools/jeeves-tools.tgz) and which ends with the credential or the access of whoever made it. A name without a version gives the file served now; a version no longer served answers 404, as does everything while the instance offers none.

**Access:** `insider`: an identity (session or insider/machine key); every path the request addresses must be in its scopes; also an insider's MCP key (`Authorization: Bearer`).

**Request:**

| Field | In | Type | Description |
| --- | --- | --- | --- |
| `file` | path | `string` | jeeves-tools.tgz or jeeves-admin.zip for the file served now, or jeeves-tools-<version>.tgz or jeeves-admin-<version>.zip for one version. |

**Response:** `application/octet-stream` bytes.
