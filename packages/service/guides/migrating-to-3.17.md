---
title: Migrating to 3.17
---

# Migrating to 3.17

jeeves-server 3.17.0 is additive: an existing caller, config or document keeps working unchanged. It is released together with `@karmaniverous/jeeves-server-openclaw` 0.17.0, `@karmaniverous/jeeves-server-core` 0.6.0 and `@karmaniverous/jeeves-server-sdk` 0.3.0.

The only replies that change for a request that worked in 3.16.1 are listed below, each by the name of the test scenario that records it: the rendering changes of the content-safety work, fixes that turn a plainly wrong result into an error, capability lists that now report what the server actually offers, and the OAuth callback page's title.

## Changed replies

### Diagram exports and capability lists

- **`diagramExport mermaid default cached`**: `GET /api/mermaid-export/*` and `GET /api/plantuml-export/*` answer **400** `SERVER_EXPORT_UNSUPPORTED` for a `format` the engine can't produce on this host, naming the formats it can. 3.16.1 sent SVG instead, under the requested name, so a "PDF" could be an SVG file. Leaving `format` out still gives SVG. Mermaid produces `svg`, `png` and `pdf`; PlantUML produces `svg` and `png`, plus `pdf` and `eps` when `plantuml.jarPath` is set. `GET /api/link-info/*` lists exactly these, and the web download menu now offers only them (#283).
- **`status`**, **`status insider key`**: `/status` `health.exports` is computed instead of fixed: `directories` is `["zip","tar"]` (3.16.1 said `["zip"]`, although `tar` worked) and `diagrams` lists every format at least one engine produces here: `["svg","png","pdf"]`, plus `eps` with a local PlantUML jar (3.16.1 always said `["svg","png"]`). A given file's formats come from `GET /api/link-info/*` (#283).
- **`linkInfo directory`**: for a directory, an insider's `exportLinks` lists `tar` after `zip`, as `GET /api/export/*` accepts both (#294).

### OAuth callback page

- **`oauth callback error`**, **`oauth callback unknown state`**, **`oauth callback no params`**: the page `GET /oauth/callback` shows is titled with the server's `branding.name` ("Acme Docs — Authorization Error"); 3.16.1 always said "Jeeves Server". Status codes and messages are unchanged, and every part of the page is now HTML-escaped, so a provider's `error_description` shows as text (#294).
