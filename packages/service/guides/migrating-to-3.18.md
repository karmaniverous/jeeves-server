---
title: Migrating to 3.18
---

# Migrating to 3.18

jeeves-server 3.18.0 is additive: an existing caller, config or document keeps working unchanged. It is released together with `@karmaniverous/jeeves-server-core` 0.7.0, `@karmaniverous/jeeves-server-sdk` 0.4.0 and `@karmaniverous/jeeves-server-mcp` 0.2.0.

## Changed replies

None. Every reply a request got from 3.17.0 is the reply it gets from 3.18.0; the wire baseline, recorded from 3.17.0, holds for every recorded request. A reply that ever has to change is listed here by the name of the test scenario that records it.
