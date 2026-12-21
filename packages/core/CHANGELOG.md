# Changelog

All notable changes to this project will be documented in this file.

## [0.10.0] - 2026-12-21

### 💼 Other

- Merge remote-tracking branch 'origin/main' into feature/s5-hook-foundation
## [0.9.0] - 2026-12-15

### 🚀 Features

- Insider event routes and X-Event-Key at /event
- Server_record files a record to the insider routes
- *(core)* Raw.trustedPaths config block
- *(core)* Add the optional claude config block
- *(core)* Catalog entries for the Claude plugin and its status object
- The MCP page becomes the dashboard (S4)

### 🐛 Bug Fixes

- *(core)* Describe X-Event-Key in openapi.json and the catalog tests
- Answer the independent review of insider routes and server_record
- Refuse exclusions in raw.trustedPaths and say globs match without case
- *(core)* Use zod's error option for the exclusion message
- Answer the independent review of plugin generation
- The generation error's message goes to admins only
- One event log index, rebuilt when the log path changes

### ⚙️ Miscellaneous Tasks

- Move every package to @karmaniverous/jeeves ^0.17.0
- Release @karmaniverous/jeeves-server-core v0.9.0
## [0.8.0] - 2026-12-08

### 🚀 Features

- *(core)* Authorization-server config, permission levels, resources and grant schema
- Access tokens as bearer identities, held to resource and level; grant entries and authStatus.via
- *(core)* A clients.allow entry needs a path; a bare origin is refused
- *(core)* Ship KNOWN_CLIENTS and clients.known
- *(client)* Connected apps and key-less connections on the MCP page
- *(core)* Describe the OAuth flow in openapi.json

### 🐛 Bug Fixes

- *(service)* Grants lists only grants that still count
- *(core)* Refuse mcp.allowedOrigins entries no Origin can match
- *(core)* Accept extension ids as spelled; refuse null and opaque-scheme wildcards
- *(core)* Enforce the known-client rule in knownClientSchema
- *(core)* Refuse a known client that is a prefix once parsed

### 💼 Other

- Move every package to @karmaniverous/jeeves ^0.14.0

### 📚 Documentation

- *(core)* One comment per known client
- *(core)* One comment rule for every known client
- *(core)* PERMISSION_WORDS and the oauth2 scheme in the README

### 🧪 Testing

- *(core)* Refuse bare-origin spellings only the parsed path catches

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.8.0
## [0.7.0] - 2026-12-06

### 🚀 Features

- Partial reads, find and fileEdit over the API and MCP (#358)
- FileEdit takes at most 100 edits (Decision 121)
- Upload replace and upload links (#359)

### 🐛 Bug Fixes

- Review findings on fileEdit, and the new tests split under 300 lines
- *(core)* FileUpload's query takes any replace or expectedSha256, as 3.17 did

### 💼 Other

- Centralized .env.local
- Removed cross-env
- Restored color to build

### 📚 Documentation

- Find's paging keeps a lineCount window

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.7.0
## [0.6.0] - 2026-12-04

### 🚀 Features

- *(oauth)* Default token lifetime, forced refresh, provider token fields kept (#275)
- *(status)* System status page for admins (#325)
- *(core)* Error codes for confirmation, media, size and partial failure
- *(config)* 3.17 config keys with defaults and ceilings
- *(events)* One event log for webhook and server entries
- *(core)* MCP key derivation and the bearer scheme on MCP-key entries
- RevokeSessions entry (self / all, confirmHost, sessionOnly)
- Sanitize every rendered view; svg responses gain sanitized html
- *(service)* PlantUML render policy and renderDiagram (T11)
- *(core)* Browse listing parameters and batch fields (Decision 40)
- *(core)* File and folder operation entries
- *(core)* FileUpload catalog entry with a raw body
- *(core)* FileImage, downloadLink and guide entries; fileContent binary, maxBytes and links; rules and skill text in core
- Write only what you read (T16a, Decision 78)
- MCP key routes mcpKey, mcpKeyCreate, mcpKeyRotate (T18, Decisions 33, 35)
- The MCP page (T18, T12a, T9a; Decisions 35, 81)
- One render pool for every diagram render (T27b, T27c)
- The plugin's key as consumer config (#339, Decisions 83, 85)
- *(sdk)* An MCP-key credential, and the listing values (T19, T12b)

### 🐛 Bug Fixes

- *(config)* Strip mermaidCliPath with a warning, like the other deprecated keys (#294)
- *(diagrams)* Export formats, embedded PlantUML includes, durable diagram registry, html blocks (#283, #287, #294, #324)
- *(events, build)* Event links signed by an admin's own key; no TS warnings in the build (#298)
- *(editing, events, watcher)* Block edits keep the file, conflicts are 409, event log appends, watcher key (#286, #294)
- Review nits for search, roots, the OAuth callback, build excludes
- *(oauth)* No nested tokens in extra; refresh=false accepted
- *(plantuml)* PDF-enabled jar; empty renders never served or cached (#328)
- Review round 1 for T9
- *(service)* Restrict PlantUML for MCP keys only (owner decision)
- Review round 1 (R1-R8)
- Review round on d1487fc (F1-F8, F10)
- Follow-up review nits (rename never answers SERVER_INCOMPLETE; every errors row read)
- Review 3 nits (no cancel mid-rotation; publicContent description; test name)
- Review 1 (slice keys always redacted, reserved consumer ids, CLI texts named)
- Review 2 nits (throws docs, CLI texts with their 3.16.1 wording, blank key message, queued abort test)
- No body answers 428; CONIN$/CONOUT$ and trailing dots; names checked in the client (#351)
- RenderDiagram's refused render, body limit and restricted jar environment (#351)
- *(service)* FileWrite answers the browse path; departure keys unique across modules (#351)
- Only PlantUML's own refusal is a 400; review notes (#351)

### 💼 Other

- ﻿[3-17] fix(paths, links, config): Linux root mapping, share query on breadcrumbs, config validated as startup reads it (#293, #299, #294)

#293: on Linux every root keeps its id in URLs, the default `root` at `/`
too (rootUrlOf, the inverse of urlPathToFs), so breadcrumbs, search
browsePaths and resolve-path give URLs the routes resolve. Markdown path
links follow the roots (linkPathRoots): only existing paths under a root,
mapped the same way. The platform functions take the platform as an
optional parameter (as pathIndex does), so Linux mapping is tested on
every OS.

#299: one helper (browseRoute) builds in-app /browse routes; under a share
link they keep the page's auth query. Directory entries and now the
header's breadcrumbs use it.

#294 items:
- OAuth callback page titled with branding.name; every part escaped (the
  provider's error_description was echoed unescaped).
- Event schemas compiled once per loaded config (WeakMap), not per webhook.
- config validate and POST /config/apply validate the file as startup
  reads it: core prepareConfigFile + jeevesConfigFileSchema (deprecated
  keys stripped, ${VAR}s substituted); the raw file is still written.
- publicUrl comment says what uses it.
- Config template: dangling $schema dropped; publicUrl added so it
  validates (Google sign-in needs it); a test keeps it valid.

#298 (event links) is not in this commit: its design waits on the owner.

Wire departures: oauth callback error / unknown state / no params (title
from branding), named in guides/migrating-to-3.17.md.
- *(service)* PlantUML 1.2026.10, the stock jar (it writes PDF)

### 🚜 Refactor

- Every touched source and test file under 300 lines
- SOLID/DRY pass over the PR diff
- *(events)* Kind-typed appendEvent, OperationLogEntry from core; docs order
- Client texts out of core; new @karmaniverous/jeeves-server-mcp
- MCP texts as jeeves 0.13 content recipes
- Shared key-seed, type-filter and config-type rules (#351)

### 📚 Documentation

- A held config lock is 409 for every config write; mcp.scopes in the refine table
- Folder listings in the guides; tighter listing tests
- /mcp endpoint and the render cap (T27)
- The T29 docs pass (T20)
- SDK bearer credential, MCP guide limits and docs/TSDoc drift (#351)

### 🧪 Testing

- Table-driven config-write refusals; sorted imports
- Magic-link sign-in, config refinement rules, writer without insiders
- *(core)* ExpectedSha256 is a hex SHA-256 (mutation check)

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.6.0
## [0.5.0] - 2026-11-15

### 🚀 Features

- *(core)* SERVER_CATALOG endpoint catalog, error codes and OpenAPI document (#291, #315)
- *(service)* DefineError errors for every SERVER_* code, registerErrorHandlers for JSON routes (T7, #315)
- *(service)* One rotation route, fileWrite under the file lock, status redirect URIs, redacted configApply (#292, D11, D15, D17, D20)
- *(service)* Document titles - fileContent title, tab title {title} - {brand}, <title>/og:title in the gated /browse shell within a 1.5 s budget (T15, #262)
- *(service)* Export cache keyed by content, style, version and images (#288)
- *(export)* Named PDF print styles (printStyles, jeeves.print, X-Print-Style)
- *(service)* Google sign-in rejection page, auth.accessContact, SERVER_SIGN_IN_REJECTED, redirect-URI startup log, googleSignIn naming (T19, #304, #270)
- *(service)* Event queue reliability (#302, #285)
- *(runner,oauth)* [**breaking**] Runner proxy allow-list; oauthToken refuses scoped machine keys (D28)

### 🐛 Bug Fixes

- *(runner)* Refuse . and .. job IDs so the proxy stays on /jobs/<id>
- *(service)* Encode insider share-for URLs, refuse control-char runner IDs and encoded dot share segments (T22 final review)

### 🚜 Refactor

- *(core)* Re-export the link-key functions from @karmaniverous/jeeves (#307)

### 📚 Documentation

- [**breaking**] Migrating to 3.16 guide, READMEs and the jeeves-server skill for 3.16.0 (#274)

### 🧪 Testing

- Cover gaps in touched modules (deep-share key, scope refs, search grouping, link-target normalisation, block hover toolbar)

### ⚙️ Miscellaneous Tasks

- Require Node >=24.22.2 in every package, CI and the CLI start-up check
- Release @karmaniverous/jeeves-server-core v0.5.0
## [0.4.0] - 2026-10-14

### 🚀 Features

- *(auth)* Accept the URL key as k as well as key (#279)
- *(core)* TrustProxyHeaders config setting; core 0.4.0
- *(share)* Report isDirectory from /api/share; server_share returns rawUrl for plain and deep file shares, none for directories

### 🐛 Bug Fixes

- *(release)* GitHub release notes and changelog use the new version tag (#276)
- *(release)* Match npm-package-template-ts#30 exactly (#276)
- *(config)* Require publicUrl when login flows are configured
- *(events)* Restrict /api/events to unscoped insiders
- *(release)* Pass the package-prefixed tag to git-cliff

### 📚 Documentation

- Sync guides, skill, README and endpoint catalog with 3.15.0 behaviour
- *(core)* Document ShareResponse.isDirectory; test /api/share isDirectory with and without a trailing slash

### 🧪 Testing

- *(events)* Pin the strict rule for insiders with any scopes configured
- Replace constant-only and weak assertions with behaviour checks
- *(core)* Assert whole-config validity when a login flow is accepted

### ⚙️ Miscellaneous Tasks

- Revert package version bumps (releases are done locally)
- Release @karmaniverous/jeeves-server-core v0.4.0
## [0.3.0] - 2026-09-29

### 💼 Other

- Updated jeeves-core

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.3.0
## [0.2.1-3] - 2026-09-28

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.2.1-3
## [0.2.1-2] - 2026-09-27

### 🐛 Bug Fixes

- Update root package-lock.json in release-it after:bump hook

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.2.1-2
## [0.2.1-1] - 2026-09-27

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.2.1-1
## [0.2.1-0] - 2026-09-27

### 🚀 Features

- *(openclaw)* [**breaking**] Standard OpenClaw plugin on jeeves core 0.6.0 with lazy configRoot
- *(openclaw)* Pass lazy apiUrl to createPluginToolset; pin core 0.6.0-4

### 🐛 Bug Fixes

- *(release)* Use --github.preRelease for release-it 21

### ⚙️ Miscellaneous Tasks

- Apply prettier across the repo; ignore generated CHANGELOGs
- Release @karmaniverous/jeeves-server-core v0.2.1-0
## [0.2.0] - 2026-06-25

### 🐛 Bug Fixes

- Prevent overlapping event queue batches, add eventQueue config (#245)
- Remove publicUrl from plugin config, make eventQueueConcurrency configurable (#245, #247)
- Address Copilot review — drainLoop error handling, resolve-path 404/400, absolute path validation, stale cursor recovery (#245, #247)

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.2.0
## [0.1.7] - 2026-06-15

### 🐛 Bug Fixes

- Resolve lint warnings — tsdoc escaping, restore eslint-disable, setState anti-pattern

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.1.7
## [0.1.6] - 2026-06-14

### 🚀 Features

- Expand config schema for magic link auth and instance branding

### 🐛 Bug Fixes

- Resolve lint errors (prettier, deprecated z.email, unnecessary optionals, async mocks)

### 🚜 Refactor

- SOLID/DRY pass - generic TTL map, DEFAULT_BRANDING, setSessionCookie, renderErrorPage, export DEFAULT_TEMPLATE

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.1.6
## [0.1.5] - 2026-06-13

### 🚀 Features

- Add logging.level and logging.file config support (#213)
- Shared endpoint catalog in core package (#210)

### 📚 Documentation

- Sync README, guides, and core exports with touched code

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.1.5
## [0.1.4] - 2026-06-11

### 💼 Other

- Updated core
- Updated jeeves/core

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-core v0.1.4
## [0.1.3] - 2026-05-29

### ⚙️ Miscellaneous Tasks

- Update dependencies via ncu --peer
- Release @karmaniverous/jeeves-server-core v0.1.3
## [0.1.2] - 2026-05-13

### 🚀 Features

- Export config Zod schema via core package (#204)

### 🐛 Bug Fixes

- Resolve lint errors in export ordering and stale disable directive
- Strip BOM and repair encoding artifacts in schema.ts; remove fixknip2.js

### 💼 Other

- Merge remote-tracking branch 'origin/main' into chore/git-cliff-changelogs

# Conflicts:
#	packages/service/package.json

### ⚙️ Miscellaneous Tasks

- Apply safe dependency updates
- Update all deps and migrate core/service to rollup+ts builds
- Merge main into branch, resolve package.json conflicts
- Add missing npm metadata to core package.json
- Release @karmaniverous/jeeves-server-core v0.1.2
## [0.1.1] - 2026-05-12

### ⚙️ Miscellaneous Tasks

- Add npm publish safety net (.npmignore + gitignore *.local)
- Add files whitelists and npm-pack-check CI workflow
- Switch from auto-changelog to git-cliff
- Release @karmaniverous/jeeves-server-core v0.1.1
## [0.1.0] - 2026-04-22

### 💼 Other

- Public package

### 🚜 Refactor

- Rename shared package to @karmaniverous/jeeves-server-core

### ⚙️ Miscellaneous Tasks

- Add release-it infrastructure to core package
- Release @karmaniverous/jeeves-server-core v0.1.0
