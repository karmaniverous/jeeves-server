# Changelog

All notable changes to this project will be documented in this file.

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

### 💼 Other

- MCP guide and instructions as Markdown files (unverified)
- Updated core
- Centralized .env.local

### 🚜 Refactor

- Client texts out of core; new @karmaniverous/jeeves-server-mcp
- MCP texts as jeeves 0.13 content recipes

### 📚 Documentation

- /mcp endpoint and the render cap (T27)
- Review 1 nits (/mcp methods, contract exports, README pointers)
- The revoke dialog and the MCP guide say download links survive until they expire (#351)
- SDK bearer credential, MCP guide limits and docs/TSDoc drift (#351)
