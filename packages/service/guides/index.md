---
title: Service Guides
children:
  - ./user-guide.md
  - ./setup.md
  - ./sharing.md
  - ./exports.md
  - ./event-gateway.md
  - ./deployment.md
  - ./api-integration.md
  - ./api-reference.md
  - ./mcp-for-users.md
  - ./claude-plugin.md
  - ./migrating-to-3.16.md
  - ./migrating-to-3.17.md
  - ./migrating-to-3.18.md
  - ./migrating-to-3.19.md
  - ./migrating-to-3.20.md
  - ./migrating-to-3.22.md
  - ./migrating-to-3.23.md
  - ./migrating-to-3.24.md
  - ../CHANGELOG.md
---

# Service Guides

- [User Guide](./user-guide.md) — Browsing, searching, sharing, exports, and keyboard shortcuts.
- [Setup & Configuration](./setup.md) — Installation, auth modes, JSON config, named scopes, and config reference.
- [Insiders, Outsiders & Sharing](./sharing.md) — The access model, HMAC key derivation, expiring links, and key rotation.
- [Exporting & Downloads](./exports.md) — PDF, DOCX, SVG, PNG, and ZIP export via Puppeteer and bundled Mermaid/PlantUML, and [downloading without a browser](./exports.md#without-a-browser).
- [Event Gateway](./event-gateway.md) — Webhook receiving, JSON Schema matching, JsonMap body transforms, and durable queue processing.
- [Deployment](./deployment.md) — Running as a service (NSSM/systemd), reverse proxy setup, HTTPS, and updates.
- [API & Integration](./api-integration.md) — SDK usage, route behaviour, error codes, Windows path conversion, share link generation, and AI assistant usage.
- [API Reference](./api-reference.md) — Every route of the endpoint catalog: method, path, access class, parameters and response (generated).
- [Using Jeeves from your AI client (MCP)](./mcp-for-users.md) — Installing the Claude plugin, the MCP key and apps connected without a key: what each can do, how to get the most out of it, and keeping it safe (shown in the web UI at `/connect/guide`, linked from its Connect page).
- [The Claude plugin (operators)](./claude-plugin.md) — What an instance needs to generate and serve its Claude plugin, where it comes from, and what administering the host means.
- [Migrating to 3.16](./migrating-to-3.16.md) — Breaking changes in 3.16.0: error bodies and codes, removed routes, admin-only `/config`, Node 24.22.2, plugin 0.16.0.
- [Migrating to 3.17](./migrating-to-3.17.md) — What changes for existing callers in 3.17.0 (additive: MCP endpoint, file operations, content safety).
- [Migrating to 3.18](./migrating-to-3.18.md) — What changes for existing callers in 3.18.0 (additive: editing and uploads over MCP on one safe write path).
- [Migrating to 3.19](./migrating-to-3.19.md) — What changes in 3.19.0 (additive: an optional OAuth authorization server for MCP apps, Connected apps).
- [Migrating to 3.20](./migrating-to-3.20.md) — What changes in 3.20.0 (additive: the Claude plugin's server work).
- [Migrating to 3.22](./migrating-to-3.22.md) — What changes in 3.22.0 (the MCP page becomes the Connect page, at `/connect`).
- [Migrating to 3.23](./migrating-to-3.23.md) — What changes in 3.23.0 (the server rotates its log file).
- [Migrating to 3.24](./migrating-to-3.24.md) — What changes in 3.24.0 (a config check before the restart, levels in scopes).
- [Changelog](../CHANGELOG.md) — Release history for `@karmaniverous/jeeves-server`.
