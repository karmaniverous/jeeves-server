---
title: Migrating to 3.22
---

# Migrating to 3.22

What changes for existing callers, configs and documents in jeeves-server 3.22.0.

## The MCP page is now the Connect page

The web UI's **MCP** page is now **Connect**, in the header, the account menu, its title and its breadcrumbs. It moves from `/mcp-key` to `/connect`, and its user guide from `/mcp-key/guide` to `/connect/guide`. The old addresses redirect to the new ones, so bookmarks and shared links keep working.

Nothing a client uses changes: the MCP endpoint is still `/mcp`, the key's API routes are still `/api/mcp-key` and `/api/mcp-key/rotate`, and every existing MCP key and client setting keeps working.

## New: wide tables scroll inside their card

In the web UI, a Markdown table wider than its reading card now scrolls sideways inside the card instead of running past its border. PDF and Word exports are unchanged.

## Changed replies

Each is listed by the name of the test scenario that records it. Every other recorded reply is the one 3.21.0 sent.

- **`spa mcp page session`**: `GET /mcp-key` answers **302** to `/connect`, keeping the query, instead of serving the page.
- **`spa mcp guide session`**: `GET /mcp-key/guide` answers **302** to `/connect/guide`, the same way.
