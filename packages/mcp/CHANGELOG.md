# Changelog

All notable changes to this project will be documented in this file.

## [0.7.0-2] - 2026-12-28

### 🚀 Features

- Transcript sharing in the catalog, the MCP tools and the plugin generator
- *(claude)* Tell nobody to set a key or variables for transcripts any more
- Save a project's main chat through the connector

### 🐛 Bug Fixes

- Have Claude send a project's main chat itself, and what the hooks can't

### 📦 Dependencies

- *(deps)* Take @karmaniverous/jeeves-server-core 0.12.0-0

## [0.6.0] - 2026-12-26

### 🚀 Features

- Offer jeeves-tools and jeeves-admin to those with access
- *(service)* Let an MCP key download raw files and exports
- *(service)* Signed download links to exports

### 🔨 Refactoring

- Fix what the shared lint rules find

### 📚 Documentation

- Comment every exported property
- Describe MCP access by scopes in the guides, the MCP guide and the access diagram
- *(mcp)* Name export links in the tool table and the skill
- *(service,mcp,sdk)* Name every header and entry an MCP key downloads with
- *(service,mcp)* Name what changes for exports and download links in 3.22

### 🧪 Testing

- Remove tests that repeat a declaration, a copy or another test

### ⚙️ Chores

- Move onto @karmaniverous/repo-tools
- Upgrade repo-tools to 0.4.2

### 📦 Dependencies

- *(deps)* Move every package to @karmaniverous/jeeves 0.18.0
- *(deps)* Take @karmaniverous/jeeves-server-core 0.11.0-0

### 💼 Other

- Updated mcp deps

## [0.5.0] - 2026-12-21

### 📦 Dependencies

- *(deps)* Update dependencies within peer constraints; jeeves 0.17.2, watcher-sdk 0.6.0, rollup 5

### 💼 Other

- Updated core

## [0.4.0] - 2026-12-15

### 🚀 Features

- Server_record files a record to the insider routes

### 📚 Documentation

- *(mcp)* A search section in server_guide, and the MCP_SKILL comment

### ⚙️ Chores

- Move every package to @karmaniverous/jeeves ^0.17.0

### 💼 Other

- Updated core

## [0.3.0] - 2026-12-08

### 🐛 Bug Fixes

- Say which links outlive Revoke all sessions and a rotated key

### 📚 Documentation

- *(mcp)* Tell clients about OAuth grants and their levels

### 🔧 Build & CI

- Move every package to @karmaniverous/jeeves ^0.14.0

### 📦 Dependencies

- *(deps)* Patch and minor updates

### 💼 Other

- Updated core

## [0.2.0] - 2026-12-06

### 🚀 Features

- Partial reads, find and fileEdit over the API and MCP (#358)
- FileEdit takes at most 100 edits (Decision 121)
- Upload replace and upload links (#359)

### 🐛 Bug Fixes

- Review findings on fileEdit, and the new tests split under 300 lines

### 📚 Documentation

- Upload replace and upload links in the guides (#359)
- Find's paging keeps a lineCount window

### 💼 Other

- Removed cross-env
- Restored color to build
- Updated core

## [0.1.0] - 2026-12-04

### 🚀 Features

- *(mcp)* MCP tool settings beside MCP_TOOL_ENTRIES

### 🐛 Bug Fixes

- Review round on d1487fc (F1-F8, F10)
- Follow-up review nits (rename never answers SERVER_INCOMPLETE; every errors row read)
- Review 5 nits (fallback tested by behaviour; tests use serverGuide; docs)
- Review 6 nits (fallback test sees the fallback used; guide-only wording)
- Review 1 (MCP_TOOL_PREFIX and MCP_SKILL in the contract; nits)
- *(service)* Fence the config's lock and temporary files from MCP keys (#351)
- *(service)* One leading slash accepted on every path input (#351)
- RenderDiagram's refused render, body limit and restricted jar environment (#351)
- *(service)* An empty segment after the root is collapsed, or 400 on the operations (#351)

### 🔨 Refactoring

- Client texts out of core; new @karmaniverous/jeeves-server-mcp
- MCP texts as jeeves 0.13 content recipes

### 📚 Documentation

- /mcp endpoint and the render cap (T27)
- Review 1 nits (/mcp methods, contract exports, README pointers)
- The revoke dialog and the MCP guide say download links survive until they expire (#351)
- SDK bearer credential, MCP guide limits and docs/TSDoc drift (#351)

### 💼 Other

- MCP guide and instructions as Markdown files (unverified)
- Updated core
- Centralized .env.local
