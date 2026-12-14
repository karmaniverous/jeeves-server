---
title: Migrating to 3.20
---

# Migrating to 3.20

jeeves-server 3.20.0 is additive: with no `claude` block, no plugin package installed and no insider event routes, an existing caller, config or document keeps working unchanged. It is released together with `@karmaniverous/jeeves-server-core` 0.9.0, `@karmaniverous/jeeves-server-mcp` 0.4.0, `@karmaniverous/jeeves-server-sdk` 0.6.0 and the OpenClaw plugin 0.20.0 (dependency updates only), and every package moves to `@karmaniverous/jeeves` `^0.17.0`.

## New: insider routes

An event route marked `"insiders": true` takes only events insiders send as themselves: with their MCP key in the `X-Jeeves-Event-Key` header at `/event`. The server stamps the insider on each one (a top-level `identity` and `receivedAt` in what the command reads), and webhooks never reach such a route. A failed command on one is retried three times from `<eventQueue>.retry.jsonl` ([Event Gateway](./event-gateway.md#insider-routes)). Without an insider route, `/event` answers as before; a request with `X-Jeeves-Event-Key` that is no insider's MCP key is refused with `401`. An `X-Event-Key` header (Bitbucket sends one) is ignored, as in 3.19.

## New: `server_record`

`POST /api/record`, the MCP tool `server_record`, files a record (`jeeves.claude.record`) to the insider routes as the caller. It needs a grant at `write` or above, or an insider's MCP key; any other credential is `403` naming `write`. A retry with the same `recordId` within a day gets the same `receivedAt` ([Event Gateway](./event-gateway.md#insider-routes)). MCP clients see one more tool (23, from 22).

## Changed replies

None. Every reply a request got from 3.19.0 is the reply it gets from 3.20.0; the wire baseline, recorded from 3.19.0, holds for every recorded request. A reply that ever has to change is listed here by the name of the test scenario that records it.
