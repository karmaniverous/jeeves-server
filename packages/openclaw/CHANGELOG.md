# Changelog

All notable changes to this project will be documented in this file.

## [0.23.0-0] - 2026-12-27

### 📚 Documentation

- *(service,openclaw)* Say what a server without the PlantUML jar can't do

### 🧪 Testing

- Take the Connect page's headings and tool texts from their source

### 📦 Dependencies

- *(deps)* Take @karmaniverous/jeeves-server-core 0.12.0-0, @karmaniverous/jeeves-server-sdk 0.9.0-0

## [0.22.0] - 2026-12-26

### 🚀 Features

- *(service)* Print styles can read the document's front matter and title

### 🐛 Bug Fixes

- Let the service and openclaw be released with today's packages

### 🔨 Refactoring

- Fix what the shared lint rules find

### 📚 Documentation

- *(openclaw)* Note blank last page and front matter box in PDF export
- Another grantDir turns the authorization server off; 3.22 loads the OpenClaw slice by itself
- *(openclaw)* 3.22 loads the slice by itself, and its config file needs expectedSha256

### 🧪 Testing

- Remove tests that repeat a declaration, a copy or another test
- *(service)* Every wire departure is replayed by one test

### ⚙️ Chores

- Move onto @karmaniverous/repo-tools
- Upgrade repo-tools to 0.4.2

### 📦 Dependencies

- *(deps)* Move every package to @karmaniverous/jeeves 0.18.0

### 💼 Other

- Merge main (running headers in PDFs) into config reload

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019XYVnG83KH8KW4Ca29Ed9e
- Merge commit '8949d8f' into feature/connect-jeeves-admin
- Merge main into bugfix/pdf-tests-without-browser

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019XYVnBsycY8A6bPDQ5Ej6r
- Updated openclaw deps

## [0.21.0] - 2026-12-21

### 📦 Dependencies

- *(deps)* Update dependencies within peer constraints; jeeves 0.17.2, watcher-sdk 0.6.0, rollup 5

### 💼 Other

- Updated core
- Updated sdk

## [0.20.1] - 2026-12-16

### 📚 Documentation

- *(openclaw)* Skill checks a recipient's scope with server_config $.resolvedInsiders before an insider link
- *(openclaw)* Review fixes for the insider scope check (directories, share-for)

## [0.20.0] - 2026-12-15

### ⚙️ Chores

- Move every package to @karmaniverous/jeeves ^0.17.0

### 💼 Other

- Updated core
- Updated sdk

## [0.19.0] - 2026-12-08

### 🔧 Build & CI

- Move every package to @karmaniverous/jeeves ^0.14.0

### 📦 Dependencies

- *(deps)* Patch and minor updates

### 💼 Other

- Updated core
- Updated sdk

## [0.18.1] - 2026-12-07

No changes to this package.

## [0.18.0] - 2026-12-06

### 💼 Other

- Updated core
- Updated sdk

## [0.17.0] - 2026-12-04

### 🚀 Features

- *(oauth)* Default token lifetime, forced refresh, provider token fields kept (#275)
- *(core)* Error codes for confirmation, media, size and partial failure
- *(core)* Browse listing parameters and batch fields (Decision 40)
- *(core)* FileImage, downloadLink and guide entries; fileContent binary, maxBytes and links; rules and skill text in core
- Write only what you read (T16a, Decision 78)
- The plugin's key as consumer config (#339, Decisions 83, 85)

### 🐛 Bug Fixes

- *(events, build)* Event links signed by an admin's own key; no TS warnings in the build (#298)
- *(editing, events, watcher)* Block edits keep the file, conflicts are 409, event log appends, watcher key (#286, #294)
- *(oauth)* No nested tokens in extra; refresh=false accepted
- *(service)* Restrict PlantUML for MCP keys only (owner decision)

### 🔨 Refactoring

- Client texts out of core; new @karmaniverous/jeeves-server-mcp
- MCP texts as jeeves 0.13 content recipes

### 📚 Documentation

- Plugin guide, deployment line, departure lists; test file re-encoded
- *(openclaw)* The plugin's skill text lives in server-core
- The T29 docs pass (T20)

### 📦 Dependencies

- *(deps)* @karmaniverous/jeeves ^0.12.0, @modelcontextprotocol/server ^2.4.0, others to latest
- *(deps)* Update dependencies to their latest (peer-compatible) versions
- *(deps)* Rollup 4.69.2, globals 17.15.0, lucide 1.85.0 (owner decision 7)

### 💼 Other

- Centralized .env.local
- Updated core
- Updated sdk
- Removed cross-env
- Restored color to build

## [0.16.1] - 2026-11-16

### 🐛 Bug Fixes

- *(openclaw)* Take server_export formats from link-info exportLinks
- *(openclaw)* Drop export formats the tool doesn't accept, anchor export URL derivation

### 🔨 Refactoring

- *(openclaw)* Server_export builds export URLs with the SDK's route-aware toExportUrl

### 🧪 Testing

- *(openclaw)* Shared export URLs on link-info routes; refactor route lookup; docs(sdk): route option TSDoc

### 💼 Other

- Updated sdk

## [0.16.0] - 2026-11-15

### 🚀 Features

- *(sdk)* Add @karmaniverous/jeeves-server-sdk, a typed browser-safe client from SERVER_CATALOG (T10)
- *(openclaw)* [**breaking**] Build the plugin on the server SDK and catalog

server_rotate_key is removed (Decision 13), and
server_export returns { path, format, url } instead of fetching the
export.


- *(service)* One Markdown document loader for file API, export and link-info
- *(service)* Document titles - fileContent title, tab title {title} - {brand}, <title>/og:title in the gated /browse shell within a 1.5 s budget (T15, #262)
- *(service)* Raw downloads - ?download=1 attachments with RFC 6266 file names, credentials replaced and other query kept by deep-share rewriting, linkInfo downloadUrl; deep share stack helpers split out (T16, #316)
- *(export)* Named PDF print styles (printStyles, jeeves.print, X-Print-Style)
- *(service)* Google sign-in rejection page, auth.accessContact, SERVER_SIGN_IN_REJECTED, redirect-URI startup log, googleSignIn naming (T19, #304, #270)
- *(service)* Event queue reliability (#302, #285)
- *(runner,oauth)* [**breaking**] Runner proxy allow-list; oauthToken refuses scoped machine keys (D28)

### 🐛 Bug Fixes

- *(openclaw)* Server_export rejects share for directory archives (insider-only)
- *(access)* Resolve catalog entries from the matched route; fail closed

### 📚 Documentation

- *(openclaw)* Record the jeeves install check against @karmaniverous/jeeves 0.11.0
- *(service)* Event queue delivery, cursor, rotation and timeouts
- [**breaking**] Migrating to 3.16 guide, READMEs and the jeeves-server skill for 3.16.0 (#274)

jeeves-server 3.16.0 (with plugin 0.16.0, core 0.5.0 and SDK 0.1.0) changes the API in a minor version: Fastify's standard error body with SERVER_* codes and status changes, POST /rotate-key and GET /share removed, /config and /config/apply admin-only (unscoped insiders and keys), /status admin fields hidden, POST /event objects only, runner proxy pass-through, export cache reset, Node >=24.22.2, server_rotate_key removed and server_export returning URLs, serverEndpoints replaced by SERVER_CATALOG and the SDK. See packages/service/guides/migrating-to-3.16.md.



### 🧪 Testing

- *(openclaw)* Record the 0.15.0 tool registration snapshot

### ⚙️ Chores

- *(skills)* Trim jeeves-server skill description to 160 chars or less
- Require Node >=24.22.2 in every package, CI and the CLI start-up check
- Remove the stale packages/service/vitest.config.js; package knip configs pass

### 📦 Dependencies

- *(deps)* Move to @karmaniverous/jeeves ^0.11.0 and bump every other dependency to latest

### 💼 Other

- Updated core
- Updated sdk

## [0.15.0] - 2026-10-14

### 🚀 Features

- *(share)* Generate share and auth URLs with k (#279)
- *(core)* TrustProxyHeaders config setting; core 0.4.0
- *(share)* Report isDirectory from /api/share; server_share returns rawUrl for plain and deep file shares, none for directories

### 🐛 Bug Fixes

- *(plugin)* Server_share rawUrl uses /api/raw/ (#278)
- *(release)* GitHub release notes and changelog use the new version tag (#276)
- *(auth)* Tighten auth on resolve-path, events and export-cache routes
- *(release)* Match npm-package-template-ts#30 exactly (#276)
- *(config)* Require publicUrl when login flows are configured
- *(sharing)* Issue plain tree keys for share-for directory links without depth
- *(events)* Restrict /api/events to unscoped insiders
- *(release)* Pass the package-prefixed tag to git-cliff

### 📚 Documentation

- K parameter, /status and /health, skill additions (#279, #259, #274)
- Deep share semantics, publicUrl and trustProxyHeaders, route auth
- Point event log readers to /api/events and fix an en dash
- Sync guides, skill, README and endpoint catalog with 3.15.0 behaviour
- Directory shares from the UI are plain; deep directory shares come from the API or plugin
- *(plugin)* Server_share links never expire when expiryDays is omitted

### 🧪 Testing

- *(openclaw)* Use the current server_share shape in the rewrite fixture
- *(events)* Pin the strict rule for insiders with any scopes configured
- Replace constant-only and weak assertions with behaviour checks

### ⚙️ Chores

- *(release)* Tag-aware changelog and release notes (#276)
- Revert package version bumps (releases are done locally)
- *(release)* Check the declared core range before releasing server and plugin

### 📦 Dependencies

- *(deps)* Update dependencies, adopt @karmaniverous/jeeves 0.7.0

### 💼 Other

- Updated core

## [0.14.1] - 2026-10-04

### 🐛 Bug Fixes

- *(service)* Address review on insider scope enforcement (#271)

## [0.14.0] - 2026-09-29

### 🚀 Features

- *(openclaw)* [**breaking**] Standard OpenClaw plugin on jeeves core 0.6.0 with lazy configRoot

the `jeeves-server-openclaw install|uninstall` CLI is gone;
install with `jeeves install server` (or `openclaw plugins install`). The
plugin no longer writes TOOLS.md; use `server_status` and the skill.


- *(openclaw)* Pass lazy apiUrl to createPluginToolset; pin core 0.6.0-4

### 🐛 Bug Fixes

- *(openclaw)* Gate only tools that read configRoot
- *(release)* Use --github.preRelease for release-it 21
- *(openclaw)* Accurate configRoot-unset startup warning (#266)
- [267] fix: tests and typecheck read core and CLI from source, not dist

Service and openclaw vitest configs alias @karmaniverous/jeeves-server-core
to packages/core/src, and their tsconfigs map it with paths, so typecheck
and tests pass on a clean checkout with no dist/. The rollup builds override
paths: {} and still build against the built core package. Service rootDir and
outDir move to tsconfig.build.json (TS 6 rejects source outside rootDir).

The config CLI test runs src/cli/index.ts through tsx instead of
dist/src/cli/index.js.

Source resolution exposes core's @deprecated mermaidCliPath, so the ignored
field is no longer copied into RuntimeConfig.

Closes #267
- Update root package-lock.json in release-it after:bump hook

### 🧪 Testing

- *(openclaw)* Merge duplicate HTTP-tool configRoot tests

### ⚙️ Chores

- *(openclaw)* Update rollup, @rollup/plugin-commonjs and zod minors
- Resolve knip findings and audit advisories (lodash-es override)
- Apply prettier across the repo; ignore generated CHANGELOGs
- *(release)* Prettier-format openclaw.plugin.json after bump

### 📦 Dependencies

- *(deps)* Ncu -u --peer across all packages
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-6
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-7
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-8
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-9

### 💼 Other

- Updated core
- Updated core
- Updated core
- Updated core
- Updated jeeves-core
- Updated core

## [0.13.0] - 2026-07-02

### 📚 Documentation

- Sync guides, skill, and API reference with #241 tar format, #252 OTP flow, #253 auth gate

## [0.12.0] - 2026-06-25

### 🐛 Bug Fixes

- Remove hardcoded j:/config fallback for configRoot (#244)
- Replace hardcoded j/ drive prefix in tool examples (#246)
- Require auth for server_resolve_path plugin tool (#247)
- Make resolve-path endpoint unauthenticated (#247)
- Remove publicUrl from plugin config, make eventQueueConcurrency configurable (#245, #247)

### 🔨 Refactoring

- Extract resolveEventPaths helper, add skipAuth to ApiToolConfig (#245, #247)

### 📚 Documentation

- Update guides for eventQueue, eventQueueConcurrency, publicUrl, server_resolve_path (#244, #245, #246, #247)
- Sync skill, guides, and config reference with touched code (#244, #245, #246, #247)

### 💼 Other

- Updated core

## [0.11.1] - 2026-06-15

### 💼 Other

- Updated core

## [0.11.0] - 2026-06-14

### 📚 Documentation

- Update guides, README, and skill for magic link auth and branding
- Fix stale auth references in setup, SKILL, and api-integration guides

### 💼 Other

- Updated core

## [0.10.8] - 2026-06-13

### 📚 Documentation

- Sync SKILL.md and api-integration guide with touched code

### 💼 Other

- Updated core

## [0.10.7] - 2026-06-11

### 🐛 Bug Fixes

- *(openclaw)* Externalize @karmaniverous/jeeves in rollup config (closes #224)

### 🔨 Refactoring

- *(openclaw)* Use builtinModules and shared external array per review

### 💼 Other

- Updated deps

## [0.10.6] - 2026-05-29

### ⚙️ Chores

- Update dependencies via ncu --peer

### 💼 Other

- Updated core

## [0.10.5] - 2026-05-16

### 🐛 Bug Fixes

- Pin jeeves-server-core dependency to ^0.1.2

## [0.10.4] - 2026-05-13

### 🚀 Features

- Add contracts.tools to openclaw.plugin.json (#203)

### ⚙️ Chores

- Add npm publish safety net (.npmignore + gitignore *.local)
- Switch from auto-changelog to git-cliff
- Bump @karmaniverous/jeeves to ^0.5.10
- Apply safe dependency updates

## [0.10.3] - 2026-05-03

### 💼 Other

- Updated jeeves-core

## [0.10.2] - 2026-04-22

### 🚀 Features

- Create shared package, add missing plugin tools, DRY types (#194)

### 🐛 Bug Fixes

- Address PR review — URL encoding, rawUrl regression, lockfile sync

### 🔨 Refactoring

- Rename shared package to @karmaniverous/jeeves-server-core

### 📚 Documentation

- Sync all documentation with current implementation

## [0.10.1] - 2026-04-22

### 💼 Other

- Updated jeeves core

## [0.10.0] - 2026-04-20

### 🚀 Features

- Markdown-it migration, block editing, OAuth2 flow (#162, #163)

### 🐛 Bug Fixes

- Resolve all pre-existing eslint errors

## [0.9.1] - 2026-04-15

### 💼 Other

- Updated jeeves-core

## [0.9.0] - 2026-04-11

### 🚀 Features

- Add publicUrl config for shareable URL rewriting (#145)
- Update TOOLS guidance to note automatic URL rewriting (#152)

### 🐛 Bug Fixes

- Address Gemini review — URL boundary, checkbox regex, Cheerio, race condition
- Toggle-checkbox route wildcard position (CI fix)

### 🔨 Refactoring

- SOLID/DRY pass across v3.7.0 changes

### 📚 Documentation

- Sync documentation with v3.7.0 implementation

### 🧪 Testing

- Improve coverage and remove trivial tests

### ⚙️ Chores

- Bump versions (service 3.7.0, openclaw 0.8.0)

## [0.7.5] - 2026-04-08

No changes to this package.

## [0.7.4] - 2026-04-05

### 💼 Other

- Unhoisted jeeves

## [0.7.3] - 2026-04-05

### 💼 Other

- Hoisted jeeves

## [0.7.2] - 2026-04-05

### 🐛 Bug Fixes

- Consume core importMetaUrl for plugin install (#150)

## [0.7.1] - 2026-04-05

### ⚙️ Chores

- Update @karmaniverous/jeeves to ^0.5.3 and bump minor/patch deps

## [0.7.0] - 2026-04-03

### 🚀 Features

- Phase 1 — core service adoption (getServiceUrl, getBindAddress, Node 22 fast-fail)
- Phase 2 — core v0.5.1 wiring (cleanup escalation, getPackageVersion, substituteEnvVars TODO)

### 📚 Documentation

- Phase 4 — documentation updates for v3.6.0

## [0.6.2] - 2026-03-31

### ⚙️ Chores

- Bump core to v0.4.6 (init before run) + fix knip issues
- Bump core to v0.4.6 (init before run) + fix knip issues

## [0.6.1] - 2026-03-30

### 🚀 Features

- Integrate descriptor.run from core v0.4.5

## [0.6.0] - 2026-03-30

### 🐛 Bug Fixes

- Use static bind default, bump openclaw core dep, remove local stub
- Add missing dirs param to server_share plugin tool (#99, #87)
- Resolve lint errors from core v0.4.4 migration

### 🔨 Refactoring

- Migrate openclaw plugin to core v0.4.4 SDK
- Adopt createPluginToolset, health-nested status, event endpoint (#87, #112, #118, #128)
- Remove Connected Services from TOOLS.md writer (closes #128)

### 📚 Documentation

- Sync documentation with SDK adoption changes
- Add title front matter to all guides

## [0.5.1] - 2026-03-25

No changes to this package.

## [0.5.0] - 2026-03-22

### 🚀 Features

- Bump core to v0.3.0 and consolidate status endpoint (#117)

### 🔨 Refactoring

- *(openclaw)* Use resolveOptionalPluginSetting for getPluginKey (#112)

## [0.4.1] - 2026-03-22

### 🚀 Features

- Add host bind and metaUrl config options

## [0.4.0] - 2026-03-21

### 🚀 Features

- Core v0.2.0 SDK adoption (#111) ([#111](https://github.com/karmaniverous/jeeves-server/pull/111))

## [0.3.1] - 2026-03-19

### 🚀 Features

- *(openclaw)* Adopt jeeves core component writer

### 🐛 Bug Fixes

- Add tagPrefix to auto-changelog config for monorepo tags
- *(openclaw)* Derive plugin version from package.json at runtime
- *(openclaw)* Address Gemini review — error handling and writer cleanup
- *(openclaw)* Bundle @karmaniverous/jeeves into plugin dist

### 🔨 Refactoring

- *(openclaw)* Use createAsyncContentCache from jeeves v0.1.1
- *(openclaw)* Resolve SOLID/DRY violations

### 📚 Documentation

- Full documentation pass with PlantUML diagrams
- Fix diagram image paths in guides

### 🧪 Testing

- *(openclaw)* Cover service commands
- *(openclaw)* Expand coverage for openclawPaths, pluginRemove, serviceCommands

### ⚙️ Chores

- *(openclaw)* Update deps, clean knip config
- *(openclaw)* Update @karmaniverous/jeeves to 0.1.3
- *(openclaw)* Use resolveWorkspacePath from jeeves 0.1.4
- *(openclaw)* Update @karmaniverous/jeeves to 0.1.5
- *(openclaw)* Update jeeves to 0.1.6, add servicePackage/pluginPackage

## [0.3.0] - 2026-03-14

No changes to this package.

## [0.2.1] - 2026-03-11

### 📚 Documentation

- Document scope override precedence in OpenClaw skill

## [0.2.0] - 2026-03-09

### 🚀 Features

- Search facets, metadata chips, and click-to-filter

### 🐛 Bug Fixes

- Server_share sends POST with JSON body instead of GET (#87)
- Server_browse and server_export route mismatches

### 📚 Documentation

- Document ?events=N query param on /api/status

## [0.1.1] - 2026-03-08

### 📚 Documentation

- Refresh README and guides for v3 CLI + config
- Add changelogs as children of package guide indexes
- Add guide index content and fix typedoc trailing comma

### 💼 Other

- Updated docs

## [0.1.0] - 2026-03-08

### 🚀 Features

- Implement OpenClaw plugin (Phase 3, Steps 11-15)

### 🐛 Bug Fixes

- Address Gemini code review feedback across PRs #65-#76
- Address all gap analysis findings
- Resolve TS2352 warnings in openclaw test mocks
- Plugin auth chain, status endpoint improvements (#83) ([#83](https://github.com/karmaniverous/jeeves-server/pull/83))
- Remove unnecessary auth from /api/status calls (endpoint is public)
- Add pattern to StatusResponse events type

### 🔨 Refactoring

- Monorepo scaffolding (Phase 1, Step 1)

### ⚙️ Chores

- Add tsdoc.json to both package roots
- Add tsdoc.json to both package roots
- Eliminate all lint warnings
- SOLID/DRY pass #3 + plugin test coverage
- Make both packages releasable
- Add knip configs, remove dead exports, clean all code quality checks

### 💼 Other

- Incorporate main (PR #77 gap-analysis)
- Zero version
- Lintfix
