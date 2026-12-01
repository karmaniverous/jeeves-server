---
title: Migrating to 3.17
---

# Migrating to 3.17

jeeves-server 3.17.0 is additive: an existing caller, config or document keeps working unchanged. It is released together with `@karmaniverous/jeeves-server-openclaw` 0.17.0, `@karmaniverous/jeeves-server-core` 0.6.0 and `@karmaniverous/jeeves-server-sdk` 0.3.0.

The only replies that change for a request that worked in 3.16.1 are listed below, each by the name of the test scenario that records it: the rendering changes of the content-safety work, fixes that turn a plainly wrong result into an error, capability lists that now report what the server actually offers, block edits that keep line endings and count only rendered checkboxes, links under a share link that keep its key, the OAuth callback page's title, and `authStatus`'s new `isAdmin` field.

## Changed replies

### Content safety: the Decision 45 exception

3.17 is additive except here. Script in a document, CSV, diagram or SVG file used to run as the viewer on the server's origin (GHSA-qjj6); with MCP keys and session revocation it could read a key or press a button for them. So rendering changes, in every view (sessions, insider and machine keys, share links), with no opt-out: this is the one recorded exception to "nothing breaking in 3.17" (Decisions 45, 54, 62, 65, 69).

- **Sanitized rendering.** Every HTML fragment the server sends for display goes through an allow-list sanitizer after rendering, diagram and link rewriting: rendered Markdown (native and rendered by jeeves-watcher), CSV tables, diagram SVG, `GET /api/file/*`'s `html`, `GET /api/public-content/*`, and so the HTML that PDF and DOCX export render. It keeps what Markdown renders (headings, lists, tables, code, quotes, `details`/`summary`, images, links), common inline and layout HTML, inline SVG drawing, `class`, `id`, `style`, `aria-*`, and exactly seven `data-` attributes, each only with a value the renderer writes (numbers for source lines and checkboxes, `mermaid` or `plantuml` for a diagram type, a 64-character hash): `data-source-start`, `data-source-end`, `data-checkbox-index`, `data-diagram-hash`, `data-diagram-type`, `data-render-state` and `data-type`. A `<style>` element is kept only when it loads nothing from another origin: one with `@import`, `image-set()`, a `url()` with a scheme other than `data:` or a protocol-relative one, or a CSS escape (`\`) is removed. It removes `script`, `iframe`, `object`, `embed`, forms and every input but the task-list checkbox, `base`, `meta`, `audio`, `video`, event-handler attributes (`on…`), `name`, `target`, other `data-` attributes, HTML comments, URLs other than `http:`, `https:`, `mailto:`, relative ones and `data:image/…` on images, SVG `foreignObject`, SVG animation, and `use` pointing outside the document. Block editing, task checkboxes, diagrams and heading anchors work as before.
- **Mermaid SVG labels.** Mermaid SVG (the viewer, embedded diagrams and SVG export) draws labels as SVG text instead of HTML in `foreignObject`, which the sanitizer removes; PNG and PDF exports are unchanged. A few Mermaid features have no SVG-text form and lose their text in the viewer: venn diagram labels, architecture icon text and KaTeX math in labels.
- **Caches.** Export and diagram cache keys include a renderer version, so nothing rendered by 3.16 is served again; an embedded diagram's hash (`data-diagram-hash`, `/api/diagram/:type/:hash`) changes with it.
- **SVG files in the viewer.** `GET /api/file/*` for an `.svg` adds `html`, the file through the sanitizer, and the web viewer shows that instead of the file; `content` is unchanged, and `raw=1` (MCP, the plugin) gets no `html`. An SVG with script, event handlers or `foreignObject` displays without them; a file with no `svg` element gets `html: ""` and the viewer says so. An `.svg` image in a document is shown the same way, from `html`; an SVG image from another site stays a plain image, and the page's share key is never added to its URL.
- **Sandboxed raw files.** Every `GET /api/raw/*` reply carries `X-Content-Type-Options: nosniff`; HTML, XHTML, SVG and XML also carry `Content-Security-Policy: sandbox`, so opened on their own they display but run no script, submit no form and can't reach the server's origin. The SVG of `/api/diagram/*`, `/api/mermaid-export/*` and `/api/plantuml-export/*` carries both headers too. `download=1` downloads as before.
- **`fileContent mermaid cached`**, **`diagram registered and cached`**, **`diagram registered svg suffix`**: diagram SVG comes back through the sanitizer, serialized as XML (`<svg …/>` where 3.16.1 sent `<svg …></svg>`), under the new hash.
- **`fileContent embedded diagram`**, **`fileContent rich (html, tasks, diagram)`**: the diagram placeholder loses its `<!--DIAGRAM:…-->` comment and gets the new hash, and raw HTML loses its event handlers (`onclick`).
- **`fileContent svg`**: the reply adds `html`.
- **PlantUML includes for MCP keys** (Decisions 52, 71; GHSA-hchf in part). A PlantUML render an MCP key triggers (`GET /api/file/*` of a `.puml` file or of Markdown with `render_diagrams=1`, and `/api/diagram/plantuml/:hash` with a bearer key) runs the jar with PlantUML's `INTERNET` security profile and no local file: URL includes (`!include https://…`, `!includeurl`, libraries on GitHub) and the bundled standard library (`!include <C4/…>`) work, and every local `!include`, `!import`, `%load_json` or `<img:…>` fails, relative ones included, so no diagram rendered for an MCP client (a prompt-injected model included) can include the server's config or any other local file. A document an MCP key writes is still rendered unrestricted when a person or a share-link viewer opens it, so a planted `!include` or `%load_json` can read a local file in that render and show it there or, through a URL include or image, send it to another host: the GHSA-hchf limitation, accepted for 3.17 by the owner. PlantUML's own folder allow-list (`plantuml.allowlist.path`) is not used: it compares paths as written, so `..` gets past it. The jar is also given empty include and allow-list paths on the command line and runs without `_JAVA_OPTIONS`, `JAVA_TOOL_OPTIONS`, `JDK_JAVA_OPTIONS` and `PLANTUML_*` variables, so the server's environment can't widen such a render. Every other render (sessions and keys, scoped or not, share links) runs `UNSECURE` as in 3.16.1: a scoped insider's diagrams can still include any local file (tracked as GHSA-hchf). No recorded reply changes.
- **Embedded PlantUML on `/api/diagram/plantuml/:hash`**: a diagram's hash now also names the render policy of the request that registered it, and a PlantUML hash is keyed with a random server secret kept in the diagram cache folder (`hash-key`, behind the MCP fence), so it can't be computed from the source. The route renders at the narrower of the registered policy and the caller's: a diagram an MCP key's request registered stays restricted for everyone, so an MCP key can't plant a document and fetch its unrestricted render by a computed hash. Embedded PlantUML hashes change once (Mermaid's don't). The reply carries `Cache-Control: private, max-age=86400, immutable` (3.16.1: `public, …`) and `Vary: Authorization`: only the browser that asked caches it, per credential. Mermaid's is unchanged.

### Diagram rendering for MCP (`renderDiagram`)

New entry `POST /api/render-diagram` (`renderDiagram`, an MCP-key route): body `{ type: 'mermaid' | 'plantuml', path?, source?, format?: 'png' | 'svg' }` with exactly one of `path` (a browse path, checked against the caller's scopes and, for an MCP key, the fence) and `source`; it answers the PNG (the default) or SVG bytes, the SVG sandboxed like the diagram routes'. PlantUML runs on the local jar only, never a PlantUML server, always restricted as above, for every caller: URL and standard-library includes work, local includes don't. Mermaid runs with `securityLevel: 'strict'` (now set on every Mermaid render; it was already Mermaid's default). A source over `diagrams.render.maxSourceBytes` or an output over `mcp.maxImageBytes` is 413 `SERVER_TOO_LARGE`; a render past `diagrams.render.timeoutMs` is 502 `SERVER_EXPORT_FAILED`; PlantUML without the jar or Java is 501 `SERVER_NOT_CONFIGURED`; Mermaid without Chrome is 503 `SERVER_CHROME_UNAVAILABLE`.

### Diagram exports and capability lists

- **`diagramExport mermaid default cached`**: `GET /api/mermaid-export/*` and `GET /api/plantuml-export/*` answer **400** `SERVER_EXPORT_UNSUPPORTED` for a `format` the engine can't produce on this host, naming the formats it can. 3.16.1 sent SVG instead, under the requested name, so a "PDF" could be an SVG file. Leaving `format` out still gives SVG. Mermaid produces `svg`, `png` and `pdf`; PlantUML produces `svg` and `png`, plus `pdf` and `eps` when `plantuml.jarPath` is set. `GET /api/link-info/*` lists exactly these, and the web download menu now offers only them (#283).
- **`status`**, **`status insider key`**: `/status` `health.exports` is computed instead of fixed: `directories` is `["zip","tar"]` (3.16.1 said `["zip"]`, although `tar` worked) and `diagrams` lists every format at least one engine produces here: `["svg","png","pdf"]`, plus `eps` with a local PlantUML jar (3.16.1 always said `["svg","png"]`). A given file's formats come from `GET /api/link-info/*` (#283).
- **`linkInfo directory`**: for a directory, an insider's `exportLinks` lists `tar` after `zip`, as `GET /api/export/*` accepts both (#294).
- PlantUML PDF works with the bundled jar: `postinstall` now downloads PlantUML 1.2026.10, whose stock jar writes PDF itself, replacing the jar an earlier install left (its stock 1.2026.2 jar wrote an empty file for PDF, served with 200 and cached). An empty render is never served or cached, and an empty PDF an earlier version cached is rendered again. A `plantuml.jarPath` of your own needs PlantUML 1.2026.4 or later (or an older `plantuml-pdf` build) for PDF (#328).

### Share links

- **`fileContent tree share of root`**: under a plain (not deep) path or tree share, links in a rendered document to pages the share covers carry the page's own `k` (and `exp`), as `/browse/<path>?k=…`, so following one opens it. 3.16.1 left them as written and the linked page answered 401. Links outside the share, external links and anchors are unchanged (#299).

### Block edits

- **`fileContent after edit-block crlf`**: block edits (`POST /api/file/*`) keep each line's ending: a CRLF file stays CRLF, a mixed file changes only the edited lines, and a file without a final line break keeps it that way. 3.16.1 rewrote every ending as LF (#286).
- **`fileContent after toggle-checkbox after fence`**: `toggle-checkbox`'s `index` counts the checkboxes the page shows, never task syntax inside code; 3.16.1 could tick a line in a code fence instead (#286).
- **`fileMutate insert-block missing file`**: `insert-block` on a missing file is 404 `SERVER_NOT_FOUND` and creates nothing; 3.16.1 answered 500 (#286).
- New, optional: `expected`, the text of the lines an `edit-block`, `delete-block`, `insert-block` (`atLine`) or `edit-cell` (`line`) addresses, as the caller last read them. When the file no longer reads so, the edit answers 409 `SERVER_CONFLICT` and writes nothing. The web UI sends it, so an edit made on a page that has gone stale asks for a reload instead of overwriting someone else's change. The web cell editor now opens with the cell's Markdown source, so saving keeps its formatting.
- File locks. Writes (`PUT /api/file/*` and block edits) wait for each other on Windows however the path is cased: 3.16.1 keyed the lock by the resolved path, case and all, so `A.md` and `a.md` could write one file at once. `PUT /api/file/*` also checks that the file exists under the lock, so a file removed while the write waited answers 404 and is not made again. Each write also takes a shared lock on every folder above the file, so the folder operations that come later in 3.17 wait for writes beneath them, and writes that start meanwhile wait for the operation. Locks are in-process: changes made outside the server are not covered.

### System status (#325)

- New admin entry `systemStatus` (`GET /api/system-status`): the state (`up`, `degraded`, `down`, `unknown`), version and problems of the server, jeeves-watcher, Qdrant (as the watcher reports its collection), jeeves-runner, jeeves-meta and the OpenClaw gateway (`/readyz` at core's `services.openclaw.url`, default `http://127.0.0.1:18789`), each checked within 3 s. The watcher is `degraded` while indexing fails, with `failingSince`.
- The web UI's System status page (`/system`, a header link for admins) shows it and checks again every 30 s. Only insiders with no scopes may use either; `/status` is unchanged.

### OAuth credentials (#275)

- A provider in `oauth.providers` may set `defaultExpiresIn` (seconds): a token sent without `expires_in` (Salesforce) then expires that long after it was obtained and `GET /api/oauth/token` refreshes it. Without it such a token never expires, as before.
- `GET /api/oauth/token?refresh=true` refreshes now, expired or not (the `oauth_token` tool's `refresh: true`); without a stored refresh token, or when the provider refuses, it answers the usual 401 `SERVER_OAUTH_REFRESH_FAILED`.
- The provider's other token-response fields are stored in the credential file as `extra`, merged on each refresh, and returned as `extra`, never with an access, refresh or ID token in it, nested ones included (Slack's `authed_user.access_token`). `refresh=false` (or `0`) is the same as leaving `refresh` out. Credential files written before 3.17 have none; their replies are unchanged.
- The OAuth callback writes a new credential under the credential file's lock, the one a token refresh holds, so a sign-in and a refresh of the same account no longer write the file at once.

### New config keys

Every new key is optional; a config without them behaves as before. A size, time or expiry limit with a ceiling can only be lowered: a higher value fails validation.

| Key | Default | Ceiling | Meaning |
| --- | --- | --- | --- |
| `mcp.maxImageBytes` | 5 MiB | 5 MiB | Largest image returned to MCP clients |
| `mcp.maxTextBytes` | 1 MiB | 5 MiB | Largest file returned as text to MCP clients |
| `mcp.scopes` | none |  | A scope value (name, list or `{ allow, deny }`) fencing every MCP key, beside the built-in protected paths |
| `files.createBase64MaxBytes` | 1 MiB | 1 MiB | Largest decoded `contentBase64` of a file create |
| `files.uploadMaxMb` | 50 | 100 | Largest upload |
| `files.copyMaxMb` | `maxZipSizeMb` |  | Largest total size of a copy or cross-drive move |
| `files.downloadLinkTtlMinutes` | 60 | 1440 | Expiry of a download link |
| `diagrams.render.timeoutMs` | 30000 | 60000 | Time limit of one diagram render |
| `diagrams.render.maxSourceBytes` | 256 KiB | 1 MiB | Largest diagram source to render |
| `browse.sortCacheSeconds` | 30 |  | How long a folder's list sorted by size or date is cached |
| `auth.sessionsValidFrom` | none |  | ISO time: every session cookie issued earlier is refused |
| `insiders.<email>.sessionsValidFrom` | none |  | ISO time: this insider's session cookies issued earlier are refused |
| `insiders.<email>.mcpSeed`, `.mcpKeyCreatedAt` | none |  | The insider's MCP seed and its time, written by the server |

The sessions keys are used from 3.17's session revocation (below); the features that use the other keys arrive with the rest of 3.17.

- **`config session`**, **`configApply unknown key`**, **`configApply valid patch (temp config)`**: the running config that `GET /config` and `POST /config/apply` report ends with `mcp`, `files`, `diagrams` and `browse`, each with its values or defaults, and no longer has `eventsLog` (see the event log below). Secrets stay `[REDACTED]`, an insider's `mcpSeed` included.

The server's own writes to its config file (a new insider key at first sign-in, a key rotation) are now made under the file lock and reload the running config at once, and a failed write is an error: `POST /api/rotate-key` answers 500 and logs nothing as rotated, and a first sign-in whose key can't be saved fails instead of signing in with a key that would be lost. 3.16.1 logged a warning and carried on. `POST /config/apply` takes the same lock, so it can no longer overwrite such a write made meanwhile. Any of these writes that finds the lock held by another (a rotation, a first sign-in or an apply) answers 409 `SERVER_CONFLICT` and changes nothing: try again.

### Events and the watcher

- One event log. The server's own entries (key rotations, export errors, queue incidents, and the 3.17 operation events), which 3.16.1 wrote to a separate `webhook-events.jsonl` that nothing read or purged, now go to the event log (`event-log.jsonl`) beside the webhook entries. They carry `ts` and a `kind`, `GET /api/events` lists them, and they are purged after `eventLogPurgeMs` (default 30 days) like every other entry. An old `webhook-events.jsonl` is no longer written and can be deleted.

- The event log is appended to (one line per event) and purged of old entries at most hourly, instead of being rewritten on every event (#294). The queue processor refuses a queued entry whose `body` is an array, as `POST /event` does.
- New config key `watcherApiKey`: the key jeeves-watcher requires (its `api.apiKey`). The server sends it with render, search and facets calls; `GET /config` shows it as `[REDACTED]`.

### MCP keys and the MCP fence

- New credential: an insider's **MCP key**, `Authorization: Bearer <key>`, derived from the insider's `mcpSeed` with its own label (the MCP page that creates it arrives later in 3.17). It is accepted only on `drives`, `browse`, `fileContent`, `fileWrite`, `linkInfo`, `renderDiagram`, `resolvePath`, `search`, `searchFacets` and `raw`, whose catalog `auth` now declares the `bearer` scheme (so OpenAPI, the SDK and jeeves see it); every other identity route answers it `403 SERVER_FORBIDDEN`, and it is never an admin.
- A request with `Authorization: Bearer` is decided by that token alone: the session cookie and URL credentials are ignored, an invalid token is `401 SERVER_UNAUTHORIZED` (anonymous on `/status` and `/api/auth/status`), and there is no share-key fallback. `GET /api/auth/status` reports a valid MCP key's insider. Requests without a bearer header are decided as in 3.16.1, with one tightening for scoped callers: a `deny` rule now also holds for the path a request resolves to, so a doubled separator or a symbolic link or junction inside a root no longer reaches a denied file (allow rules reach what they reached before, unless a deny written for the same file under another root or through a link was overridden only by an explicit allow under the spelling requested). A proxy's `Authorization: Basic` is ignored as before; a client that sent some other bearer token beside its `k` or cookie, which 3.16.1 ignored, now gets 401 and should drop the header (Decision 59).
- **The MCP fence** keeps every MCP key away from the server's config file, export cache and diagram cache, and from `mcp.scopes` (see the config table above), on top of the insider's scopes. Set `mcp.scopes` before handing out MCP keys if other administrative files live inside your roots: other services' config, `oauth.credentialDir` (refresh tokens) and the server's log folder are the usual candidates. Fence them with `deny`: a `deny` holds under every spelling of a path, while `allow` rules match the path as requested. Sessions, insider keys and machine keys are not fenced.

### Folder listings

- `browse` (`GET /api/path/*`) takes optional listing parameters (Decision 40): `sort` (`name`, `size`, `modified`, `type`; default `name`), `order` (`asc`, `desc`; default `asc`), `name` (keep entries whose name contains it, case-insensitive), `type` (`folders`, `files`, or an extension such as `md` or `.md`), `limit` (1-500; absent: every entry) and `cursor`. Folders come before files in every order. With any of them the listing answers one batch, adds `total` (entries matching the filters), `extensions` (of the folder's files, for a type filter) and `nextCursor` (absent at the end), and each entry gains `modifiedAt`, its full ISO modification time. Pass `nextCursor` back as `cursor` for the same folder with the same sort, order and filters for the next batch: entries added to or removed from the folder between batches never make another row skipped or repeated. Under a size or modified sort, an entry whose own size or time changes between batches can move past the cursor, so it may appear twice or not at all. A cursor that doesn't parse, or was made for another folder or under another sort, order or filter, is `400 SERVER_INVALID_REQUEST`; an out-of-range `limit`, `sort` or `order` is a `400` query validation error.
- **Without listing parameters `browse` answers exactly as in 3.16.1**, with one tightening: for a scoped caller (a scoped session or key, or any MCP key), a subfolder's `itemCount` now counts only the entries that caller may see, so it no longer reveals how many out-of-scope or fenced entries a folder holds. Unscoped callers get the same counts as before.
- Sorting by size or modified reads every entry's details; they are kept per folder for `browse.sortCacheSeconds` (default 30) and dropped when `fileWrite` or a block edit changes a file there. New entries show up at once.
- The web UI's folder view sorts by clicking a column header (again for the other order), filters by name and type above the list, keeps the header pinned, loads further entries as you scroll (with a **Load more** button) and keeps the sort and filters in the URL; Back returns to the same depth and scroll position. Shared folder views work the same way.
- The OpenClaw plugin's `server_browse` keeps its 0.15.0 parameters.

### Sessions and the key menu

- Session cookies now carry their issue time (`iat`). A cookie issued before `auth.sessionsValidFrom` or the insider's own `sessionsValidFrom` is refused (compared at second precision); a cookie from 3.16.1, which has no `iat`, counts as issued 30 days before it expires. Existing cookies keep working until revoked or expired.
- New entry `revokeSessions` (`POST /api/revoke-sessions`, a browser session only, `Cache-Control: no-store`): `target: 'self'` ends the calling insider's sessions and rotates their MCP key; `target: 'all'` (insiders with no scopes, `confirmHost` = the host name of `publicUrl`) ends every insider's sessions and rotates every existing MCP key. The calling browser gets a fresh session cookie. It logs `insider_sessions_revoked` and one `mcp_key_rotated` per key (`email` names the insider when another insider rotated it). Share links, insider keys and machine keys are untouched.
- The web UI's key button opens a menu: **Rotate share key** (today's rotation, now confirmed everywhere, the Runner and System status pages included) and **Revoke all sessions**, with **Just for me** / **All insiders** for insiders with no scopes.

### Auth status and event links

- **`authStatus session`**, **`authStatus scoped session`**, **`authStatus machine key`**, **`authStatus path share`**: `GET /api/auth/status` adds `isAdmin`: `true` for an insider session or machine key with no scopes configured (other than `_internal`), else `false`. The web UI offers the Event link only to admins (#298).
- New: `POST /api/event-link` signs the event gateway URL (`/event?k=…`, plus `exp` when it expires) with the calling admin's own key, so rotating that key invalidates it. `/event` now also accepts an unscoped insider's event key and honours `exp`; machine keys' event keys work as before. 3.16.1's copied Event links never worked (they were signed for the page path) (#298).

### OAuth callback page

- **`oauth callback error`**, **`oauth callback unknown state`**, **`oauth callback no params`**: the page `GET /oauth/callback` shows is titled with the server's `branding.name` ("Acme Docs — Authorization Error"); 3.16.1 always said "Jeeves Server". Status codes and messages are unchanged, and every part of the page is now HTML-escaped, so a provider's `error_description` shows as text (#294).
