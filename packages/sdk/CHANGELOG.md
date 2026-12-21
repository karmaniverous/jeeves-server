# Changelog

All notable changes to this project will be documented in this file.

## [0.7.0] - 2026-12-21

### 💼 Other

- Merge remote-tracking branch 'origin/main' into feature/s5-hook-foundation

# Conflicts:
#	package-lock.json
- Updated core
## [0.6.0] - 2026-12-15

### 💼 Other

- Updated core

### ⚙️ Miscellaneous Tasks

- Move every package to @karmaniverous/jeeves ^0.17.0
- Release @karmaniverous/jeeves-server-sdk v0.6.0
## [0.5.0] - 2026-12-08

### 💼 Other

- Move every package to @karmaniverous/jeeves ^0.14.0
- Updated core

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-sdk v0.5.0
## [0.4.0] - 2026-12-06

### 🚀 Features

- Partial reads, find and fileEdit over the API and MCP (#358)

### 💼 Other

- Removed cross-env
- Restored color to build
- Updated core

### 📚 Documentation

- Upload replace and upload links in the guides (#359)

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-sdk v0.4.0
## [0.3.0] - 2026-12-04

### 🚀 Features

- *(sdk)* An MCP-key credential, and the listing values (T19, T12b)

### 🐛 Bug Fixes

- *(service)* Restrict PlantUML for MCP keys only (owner decision)
- Review 1 (slice keys always redacted, reserved consumer ids, CLI texts named)
- Only PlantUML's own refusal is a 400; review notes (#351)

### 💼 Other

- Updated core
- Centralized .env.local

### 🚜 Refactor

- MCP texts as jeeves 0.13 content recipes

### 📚 Documentation

- SDK bearer credential, MCP guide limits and docs/TSDoc drift (#351)

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-sdk v0.3.0
## [0.2.0] - 2026-11-16

### 🚀 Features

- *(sdk)* Route-aware toExportUrl, and pdf for Mermaid sources

### 🧪 Testing

- *(openclaw)* Shared export URLs on link-info routes; refactor route lookup; docs(sdk): route option TSDoc

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-sdk v0.2.0
## [0.1.0] - 2026-11-15

### 🚀 Features

- *(sdk)* Add @karmaniverous/jeeves-server-sdk, a typed browser-safe client from SERVER_CATALOG (T10)
- *(runner,oauth)* [**breaking**] Runner proxy allow-list; oauthToken refuses scoped machine keys (D28)

### 🐛 Bug Fixes

- *(sdk)* Start the SDK at 0.1.0-0 with the server on ^0.1.0-0, so release:pre's lockfile refresh links it (T11a)

### 💼 Other

- Updated core

### 📚 Documentation

- [**breaking**] Migrating to 3.16 guide, READMEs and the jeeves-server skill for 3.16.0 (#274)

### ⚙️ Miscellaneous Tasks

- Release @karmaniverous/jeeves-server-sdk v0.1.0
