---
title: Migrating to 3.20
---

# Migrating to 3.20

jeeves-server 3.20.0 is additive: with no `claude` block, no plugin package installed and no insider event routes, an existing caller, config or document keeps working unchanged. It is released together with `@karmaniverous/jeeves-server-core` 0.9.0, `@karmaniverous/jeeves-server-mcp` 0.4.0, `@karmaniverous/jeeves-server-sdk` 0.6.0 and the OpenClaw plugin 0.20.0 (dependency updates only), and every package moves to `@karmaniverous/jeeves` `^0.17.0`.

## Changed replies

None. Every reply a request got from 3.19.0 is the reply it gets from 3.20.0; the wire baseline, recorded from 3.19.0, holds for every recorded request. A reply that ever has to change is listed here by the name of the test scenario that records it.
