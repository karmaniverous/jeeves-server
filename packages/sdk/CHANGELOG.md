# Changelog

All notable changes to this project will be documented in this file.

## [0.9.0-0] - 2026-12-27

### 📦 Dependencies

- *(deps)* Take @karmaniverous/jeeves-server-core 0.12.0-0

## [0.8.0] - 2026-12-26

### 🚀 Features

- Rename the MCP page to Connect, at /connect (#413)
- *(service)* Let an MCP key download raw files and exports

### 🔨 Refactoring

- Fix what the shared lint rules find

### 📚 Documentation

- Comment every exported property
- *(service,mcp,sdk)* Name every header and entry an MCP key downloads with

### 🧪 Testing

- Remove tests that repeat a declaration, a copy or another test

### ⚙️ Chores

- Move onto @karmaniverous/repo-tools
- Upgrade repo-tools to 0.4.2

### 📦 Dependencies

- *(deps)* Move every package to @karmaniverous/jeeves 0.18.0
- *(deps)* Take @karmaniverous/jeeves-server-core 0.11.0-0

### 💼 Other

- Updated sdk deps

## [0.7.0] - 2026-12-21

### 📦 Dependencies

- *(deps)* Update dependencies within peer constraints; jeeves 0.17.2, watcher-sdk 0.6.0, rollup 5

### 💼 Other

- Updated core

## [0.6.0] - 2026-12-15

### ⚙️ Chores

- Move every package to @karmaniverous/jeeves ^0.17.0

### 💼 Other

- Updated core

## [0.5.0] - 2026-12-08

### 🔧 Build & CI

- Move every package to @karmaniverous/jeeves ^0.14.0

### 📦 Dependencies

- *(deps)* Patch and minor updates

### 💼 Other

- Updated core

## [0.4.0] - 2026-12-06

### 🚀 Features

- Partial reads, find and fileEdit over the API and MCP (#358)

### 📚 Documentation

- Upload replace and upload links in the guides (#359)

### 💼 Other

- Removed cross-env
- Restored color to build
- Updated core

## [0.3.0] - 2026-12-04

### 🚀 Features

- *(sdk)* An MCP-key credential, and the listing values (T19, T12b)

### 🐛 Bug Fixes

- *(service)* Restrict PlantUML for MCP keys only (owner decision)
- Review 1 (slice keys always redacted, reserved consumer ids, CLI texts named)
- Only PlantUML's own refusal is a 400; review notes (#351)

### 🔨 Refactoring

- MCP texts as jeeves 0.13 content recipes

### 📚 Documentation

- SDK bearer credential, MCP guide limits and docs/TSDoc drift (#351)

### 📦 Dependencies

- *(deps)* @karmaniverous/jeeves ^0.12.0, @modelcontextprotocol/server ^2.4.0, others to latest
- *(deps)* Update dependencies to their latest (peer-compatible) versions
- *(deps)* Rollup 4.69.2, globals 17.15.0, lucide 1.85.0 (owner decision 7)

### 💼 Other

- Updated core
- Centralized .env.local

## [0.2.0] - 2026-11-16

### 🚀 Features

- *(sdk)* Route-aware toExportUrl, and pdf for Mermaid sources

### 🧪 Testing

- *(openclaw)* Shared export URLs on link-info routes; refactor route lookup; docs(sdk): route option TSDoc

## [0.1.0] - 2026-11-15

### 🚀 Features

- *(sdk)* Add @karmaniverous/jeeves-server-sdk, a typed browser-safe client from SERVER_CATALOG (T10)
- *(runner,oauth)* [**breaking**] Runner proxy allow-list; oauthToken refuses scoped machine keys (D28)

### 🐛 Bug Fixes

- *(sdk)* Start the SDK at 0.1.0-0 with the server on ^0.1.0-0, so release:pre's lockfile refresh links it (T11a)

### 📚 Documentation

- [**breaking**] Migrating to 3.16 guide, READMEs and the jeeves-server skill for 3.16.0 (#274)

jeeves-server 3.16.0 (with plugin 0.16.0, core 0.5.0 and SDK 0.1.0) changes the API in a minor version: Fastify's standard error body with SERVER_* codes and status changes, POST /rotate-key and GET /share removed, /config and /config/apply admin-only (unscoped insiders and keys), /status admin fields hidden, POST /event objects only, runner proxy pass-through, export cache reset, Node >=24.22.2, server_rotate_key removed and server_export returning URLs, serverEndpoints replaced by SERVER_CATALOG and the SDK. See packages/service/guides/migrating-to-3.16.md.



### 💼 Other

- Updated core
