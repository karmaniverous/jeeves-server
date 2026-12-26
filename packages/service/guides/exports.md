---
title: 'Exporting & Downloads'
---

# Exporting & Downloads

Jeeves Server can export files as PDF, DOCX, ZIP, or tar — turning Markdown into business-ready documents with one click.

## Export Types

| Format | Available For | How It Works |
| --- | --- | --- |
| **PDF** | Markdown, Mermaid, PlantUML | Puppeteer (Markdown) or diagram renderer (Mermaid/PlantUML) |
| **DOCX** | Markdown documents | HTML converted via `@turbodocx/html-to-docx` |
| **SVG** | Mermaid (`.mmd`), PlantUML (`.puml`, `.pu`, `.plantuml`) | Rendered via Mermaid CLI or PlantUML jar/server |
| **PNG** | Mermaid, PlantUML | Rendered via Mermaid CLI or PlantUML jar/server |
| **EPS** | PlantUML (jar only) | Vector export via PlantUML jar |
| **ZIP** | Directories | Entire directory tree compressed via [`archiver`](https://github.com/archiverjs/node-archiver) |
| **Tar** | Directories | Uncompressed tar archive via [`archiver`](https://github.com/archiverjs/node-archiver) |
| **Raw** | Any file | Direct file download |

## Using Exports

### From the UI

The **Download dropdown** (⬇️ icon) in the header shows available export options based on the current file type. Click an option and the file downloads directly — a spinner shows during generation, replaced by a checkmark on completion.

Directory archives (ZIP and Tar) and **Clear Cache** are offered to insiders only; outsiders get the formats of the file they were shared. In a directory listing reached through a deep share link, entries have no Download menu: open the entry (which uses one level of the share's depth) and download from its page.

### Markdown documents

PDF and DOCX export take any Markdown document: a `.md` or `.markdown` file, or a text file (JSON, for instance) that jeeves-watcher renders as Markdown (`renderAs: 'md'`), exported as the page shows it. Anything else answers `400 SERVER_EXPORT_UNSUPPORTED`, and link-info offers no PDF/DOCX for it. If the watcher can't be reached, exporting a file only it can render answers `502 SERVER_WATCHER_UNAVAILABLE` and nothing is cached. The reserved `jeeves` front-matter mapping is left out of the exported front matter, as on screen.

### Print styles

A PDF can be printed with a named **print style**: a stylesheet (plus optional page size, margins, header and footer) registered in the server's `printStyles` config ([Setup](setup.md#print-styles)). A document chooses one by name in its front matter:

```yaml
---
title: Daily Industry Brief
jeeves:
  print: bca-brief
---
```

- The style's CSS is added **after** the default print CSS, which is unchanged, so PDFs without a style look exactly as before. Where the default sets typography with `!important`, the style overrides it with `!important` of its own.
- The style's `page` options (`format`, or `width` and `height`, and `margin`) go to Chromium's PDF printer with `preferCSSPageSize`, so the stylesheet may also use `@page`. Unset, the page is A4 with 1 cm margins. A header or footer template turns on Chromium's header and footer (its `pageNumber`, `totalPages`, `date` and `title` classes work); the other one is left blank.
- Raw HTML is allowed in Markdown, so a document can emit `<div class="story impact-high">` for the stylesheet to target. It passes the same sanitizer as every rendered view: classes, `id`, `style` and the layout elements stay; script, event handlers and `data-` attributes other than the renderer's own are removed.
- The style's CSS can read the document's front matter, its title and whether it is one page: see [Running headers and footers](#running-headers-and-footers). The PDF's Title is the document's title.
- **PDF only.** DOCX ignores `jeeves.print` and uses the reader's Word styles.
- Every PDF response names the style it was printed with in `X-Print-Style` (`default` without one), from the cache too.
- Export never fails because of a style. An unregistered name, a value that isn't a string (or a path or URL: documents can only name a style, never point at a file) gives default styling, `X-Print-Style: default` and one warning per file and name in the server log. A style that can't be loaded (an unreadable file, or more than 5 MiB once its assets are inlined) gives default styling and an error in the log.
- Style files are read on use and reloaded when one changes, so an edited stylesheet takes effect on the next export without a restart (and is a new cache entry).

### Running headers and footers

Chrome prints CSS [page margin boxes](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@page#margin_at-rules), so a print style's stylesheet can put text in the margins, leave it off the first page and number the pages. It needs Chrome or Chromium 131 or later: an older one prints the PDF without them, and no error. Unlike a header or footer template, a margin box can use everything below. A style that uses margin boxes leaves out `headerTemplate` and `footerTemplate`.

With a named style, the server sets these on the page's root element (`<html>`) just before printing, and margin boxes inherit them:

| On `<html>` | Value |
| --- | --- |
| `--fm-<key>`, `data-fm-<key>` | Each front matter key, the `jeeves` mapping included. A new key needs no server change |
| `--jeeves-title` | The document's title: front matter `title`, else the text of the first H1, else the file name without its extension |
| `--jeeves-header-title` | `jeeves.printTitle` when set, else the document's title |
| `--jeeves-page-label: ""`, `--jeeves-single-page: 1`, class `jeeves-single-page` | Set only when the PDF is one page |

**Names.** A key is lower-cased and keeps only `a-z`, `0-9` and `-`; other characters are dropped (`Due Date` is `--fm-duedate`). A mapping's own keys are joined with `-`, so `jeeves.printTitle` is `--fm-jeeves-printtitle`. When two keys come to the same name, the first in the document has it (whole-number keys count as first); a key with nothing left is skipped.

**Values.** Text, numbers and booleans are text, an empty value is empty text, and lists and mappings are JSON. The custom properties are CSS strings, so use them as `content: var(--fm-client)`; quotes, backslashes and line breaks print as written (a line break needs `white-space: pre`). Only `--jeeves-single-page` is a number. The attributes hold the plain text, for selectors: `html[data-fm-draft="true"]`.

**A shorter title for the header.** `jeeves.printTitle` changes the running header and nothing else:

```yaml
---
title: Assessment of Data Retention Practices Across All Regions
client: Acme
jeeves:
  print: report
  printTitle: Data Retention
---
```

An example stylesheet: the title from page 2 on, and "Page 2 of 5" unless the PDF is one page:

```css
@page {
  size: A4;
  margin: 25mm 20mm;

  @top-left {
    content: var(--jeeves-header-title);
  }
  @bottom-left {
    content: var(--fm-client, '');
  }
  @bottom-right {
    content: var(
      --jeeves-page-label,
      'Page ' counter(page) ' of ' counter(pages)
    );
  }
}

@page :first {
  @top-left {
    content: none;
  }
}

/* The web page leaves space above and beside the document: start it at the margins. */
main {
  margin-top: 0 !important;
}
main > div {
  padding: 0 !important;
}

/* Front matter prints as a box above the document: leave it out. */
.frontmatter-block {
  display: none;
}
```

A title too long for one line wraps inside the margin. Chrome doesn't clip margin boxes (`overflow` and `text-overflow` do nothing there), so leave room for two lines or set `jeeves.printTitle`.

A one-page document is printed twice: once to count its pages, and again with the last row of the table set. A PDF printed with a named style has no blank last page; one without still ends with it ([#401](https://github.com/karmaniverous/jeeves-server/issues/401)).

### Images

A PDF or DOCX is rendered for the person who asks for it: an image of a file on this server is left out unless their scopes let them open that file (for a share link, its creator's scopes). A DOCX holds the same pictures as the page, each inside the file, so it needs no connection to show them. PNG, JPEG and GIF pictures go in as they are. SVG drawings, and formats Word may not show (WebP, for instance), go in as PNG, and a JPEG that a camera stored turned goes in upright. A picture that the page can't show gives way to its alternative text, and so do pictures past about 300 MB in one document.

### Export cache

Rendered PDFs and DOCX files are cached in `exportCachePath` (default `.export-cache` in the server's working directory). An entry is keyed by the document's path, the format, the Markdown as loaded (so a changed file, or changed watcher output for a file the watcher renders, is a new render), the print style, the server version, the caller's scopes and whether their diagrams may include local files, and the path, modification time and size of every local image the Markdown references (`![](…)` or `<img src>`, relative or `/path/…`). Change any of them and the next export renders afresh; old entries are simply never used again. Failed renders are never cached.

**Clear Cache** (`DELETE /api/export-cache/<path>`) removes every cached export of a file, or of every file under a directory, plus the file's cached diagrams.

### Without a browser

A script, a command line or an AI client downloads any file or export with one request. There are two ways, and each reaches **every** download: files as they are, PDF and DOCX, ZIP and tar, and diagrams.

**1. A signed address.** Ask for a link, then fetch it. The key is in the address, so nothing else has to be sent, and it opens that one download until it expires (an hour by default):

```bash
# From an MCP client: the tool server_download_link with path, and format for an export.
# From a command line:
curl -H "Authorization: Bearer <mcp-key>" "https://jeeves.example.com/api/download-link/d/docs/design.md?format=pdf"
# { "url": "https://jeeves.example.com/api/export/d/docs/design.md?format=pdf&k=…&exp=…", "exp": "…" }

curl -fo design.pdf "<url>"
```

**2. A bearer token.** Send your [MCP key](sharing.md#mcp-keys), or a connected app's access token, straight to the download's own address:

```bash
curl -fo design.pdf -H "Authorization: Bearer <mcp-key>" "https://jeeves.example.com/api/export/d/docs/design.md?format=pdf"
```

A cloud environment [set up for the Claude plugin](claude-plugin.md) adds the key to each request by itself (in `X-Jeeves-Event-Key`), so there the same command needs no header.

| You want | `format` for the signed address | Address for the bearer token |
| --- | --- | --- |
| A file as it is | none | `/api/raw/<path>` |
| A Markdown document as PDF or Word | `pdf`, `docx` | `/api/export/<path>?format=pdf` |
| A folder | `zip`, `tar` | `/api/export/<path>?format=zip` |
| A Mermaid diagram | `svg`, `png`, `pdf` | `/api/mermaid-export/<path>?format=svg` |
| A PlantUML diagram | `svg`, `png`, `pdf`, `eps` | `/api/plantuml-export/<path>?format=svg` |

`<path>` is the page's address after `/browse/`. `GET /api/link-info/<path>` lists the formats a path has.

- **Which one.** Use a signed address when the program that downloads has no key, or when you hand the download to someone. Use the bearer token to fetch many files, or the same ones again and again.
- **Always current.** An export is rendered when it is fetched, so the same signed address gives the document as it is then, not as it was when the link was made.
- **Never put the MCP key itself in an address:** it is refused there, since addresses end up in logs and in a shell's history.
- **What ends a signed address:** its expiry (`files.downloadLinkTtlMinutes`) and the end of its maker's access to the path. One to a file as it is also ends with **Rotate share key**; one to an export also ends with the credential that made it (a new MCP key, for one made with it).

| Answer | What it means |
| --- | --- |
| `400 SERVER_EXPORT_UNSUPPORTED` | The path has no such export. The message names those it has |
| `401 SERVER_UNAUTHORIZED` | No key, one that was replaced, or a signed address that expired: make a new one |
| `403 SERVER_OUT_OF_SCOPE` | The path is outside what the key's owner may read |
| `413 SERVER_ARCHIVE_TOO_LARGE` | The folder is over `maxZipSizeMb`: download its subfolders |
| `502 SERVER_WATCHER_UNAVAILABLE` | Only jeeves-watcher can render this file, and the server can't reach it. Try again later |
| `502 SERVER_EXPORT_FAILED` | The document didn't render: see [Troubleshooting](#troubleshooting) |

**Other keys.** These addresses also take a session cookie, a [machine key](sharing.md#machine-keys)'s insider key as `?k=<insider-key>`, and a share link's own query: swap `/browse/` for `/api/export/` or `/api/raw/` in a share URL and keep what follows the `?`. A share link gives no ZIP or tar.

## PDF Export

PDF generation uses [**Puppeteer**](https://github.com/puppeteer/puppeteer) with your installed Chrome/Chromium. The server:

1. Launches headless Chrome
2. Loads the rendered markdown page, authenticating with the `_internal` key once the caller's own access has been checked (so exports work from expiring and deep share links too)
3. Waits for the page to report that the document has rendered
4. Prints to PDF with print-quality settings
5. Returns the PDF as a download

### Requirements

- **Chrome/Chromium** must be installed on the server
- **`chromePath`** must point to the executable in `your config file`
- **`_internal` key** must be configured (Puppeteer uses it to authenticate)

```json
{
  "chromePath": "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "keys": {
    "_internal": "random-seed-string"
  }
}
```

### What you see is what you get

PDFs render from the same HTML as the browser view, but:

- **Prose width setting is ignored** — exports always use full width
- **Dark mode is ignored** — exports always render in light mode
- **TOC sidebar is excluded** — the document stands alone
- **Code blocks retain syntax highlighting** — colors print correctly

### Troubleshooting

**"Export failed" error:**

- Verify `chromePath` points to a valid Chrome/Chromium executable
- Ensure the `_internal` key is configured in `keys`
- Check server logs for Puppeteer errors

**Export returns 502 ("document did not render"):**

The renderer waits for the page to report `data-render-state="ready"` on its root element. If the page shows the sign-in page, an error, or never finishes, the export fails with 502 and nothing is cached. The response's `renderState` says which: `auth-required`, `error` or `timeout`. Check the `_internal` key and the server logs.

**502 with `renderState: "auth-required"` (the render page asked for sign-in):**

- The `_internal` key's derived insider key must be valid
- Verify with: `curl -s "http://localhost:<port>/insider-key" -H "X-API-Key: <_internal-seed>"`

**Timeout on large documents:**

- Large markdown files with many code blocks or diagrams take longer to render
- Each wait while the page renders is capped at 15 seconds; a page that never reports its render state fails with 502 (`renderState: "timeout"`), so very large documents may need optimization

## DOCX Export

DOCX generation converts the rendered HTML to a Word document using [`@turbodocx/html-to-docx`](https://github.com/nickmessing/turbodocx). The server renders the page in headless Chrome exactly as for PDF (authenticating with the `_internal` key and waiting for the page to report that it has rendered), turns diagrams into PNG images, and converts the resulting HTML.

DOCX exports:

- Preserve headings, tables, lists, and basic formatting
- Include code blocks (without syntax highlighting colors)
- Keep the text of a table cell on one line, code, bold text and links included
- Embed images and diagrams as pictures ([Images](#images))
- Need Chrome and the `_internal` key, like PDF exports (a page that does not render fails with 502, as above)

## Mermaid Export

Mermaid diagrams (`.mmd` files) can be exported as SVG, PNG, or PDF via the [Mermaid CLI](https://github.com/mermaid-js/mermaid-cli) (`mmdc`).

### Requirements

Mermaid CLI is bundled as a direct dependency (`@mermaid-js/mermaid-cli`) — no separate installation or configuration needed. Chrome/Chromium is required for rendering.

### Export endpoint

```
GET /api/mermaid-export/<path>?format=svg|png|pdf
```

Without `format` the export is SVG; any other format answers **400** `SERVER_EXPORT_UNSUPPORTED`, naming the formats it supports.

## PlantUML Export

PlantUML files (`.puml`, `.pu`, `.plantuml`) can be exported as SVG, PNG, PDF, or EPS.

### Rendering pipeline

PlantUML uses a **fallback rendering pipeline** — each method is tried in order until one succeeds:

1. **Local Java jar** — fastest, supports `!include` directives for complex diagrams with shared libraries. Requires Java and the PlantUML jar.
2. **Configured PlantUML servers** — self-hosted or private PlantUML server instances, tried in order.
3. **Public community server** (`plantuml.com`) — always appended as the last resort. Cannot resolve `!include` directives.

### Configuration

```json
{
  "plantuml": {
    "jarPath": "/opt/plantuml/plantuml.jar",
    "javaPath": "/usr/bin/java",
    "servers": ["https://internal.plantuml.example.com/plantuml"]
  }
}
```

Without `jarPath` the server uses the jar its [install script](deployment.md#install-scripts) downloaded, if there is one. The public community server is always the last resort.

### Export formats

| Format | Jar | Server |
| ------ | --- | ------ |
| SVG    | ✅  | ✅     |
| PNG    | ✅  | ✅     |
| PDF    | ✅  | ❌     |
| EPS    | ✅  | ❌     |

What a host offers depends on whether it has a jar: `GET /api/link-info/*`, `/status` and the web download menu list only the formats it can produce.

PDF needs a jar that writes PDF: PlantUML's stock jar does from 1.2026.4 (with OpenPDF); before that only the `plantuml-pdf-<version>.jar` build did, and the stock jar wrote an empty file. The jar that comes with the server is the stock jar of the latest PlantUML release (1.2026.10), fetched by the [install script](deployment.md#install-scripts) (#328). If `jarPath` points at a jar of your own, use 1.2026.4 or later (or an older `plantuml-pdf` build) for PDF. An empty render is never served or cached: with an older stock jar, a PDF export falls back to the servers, and answers **502** `SERVER_EXPORT_FAILED` when none of them can produce it.

### Export endpoint

```
GET /api/plantuml-export/<path>?format=svg|png|pdf|eps
```

Without `format` the export is SVG. A format this host can't produce (`pdf` or `eps` without a jar, or anything unknown) answers **400** `SERVER_EXPORT_UNSUPPORTED`, naming the formats it supports.

### `!include` support

Only the **local jar** method resolves local `!include` directives. If your diagrams reference shared PlantUML libraries (e.g., AWS icons, company style files), you need a local jar (the downloaded one, or your own in `jarPath`). The jar runs with `cwd` set to the diagram's parent directory, so relative includes resolve naturally. The same holds for PlantUML embedded in a Markdown document: relative includes, images and themes resolve against the document's folder. A cached render does not notice edits to the files it includes; see [How it works](#how-it-works).

### PlantUML includes and MCP keys

A render an **MCP key** triggers (the file view of a `.puml` file or of Markdown with its diagrams, embedded diagrams fetched with the key, and exports) runs with PlantUML's `INTERNET` profile and no local file: URL includes (such as libraries on GitHub) and the bundled standard library (`!include <C4/…>`, `<aws/…>`) work, while every local include fails, relative ones included, and the diagram shows PlantUML's error. PlantUML itself reads an include, and it knows no scopes: a local include would let a scoped person's key, or a read-only app, read any file the server can. (A file your scopes allow, your key can read directly.) So no diagram rendered for an MCP client can include a local file. A document an MCP key writes is still rendered unrestricted when a person or a share-link viewer opens it, so a planted `!include` or `%load_json` can read a local file in that render and show it there or, through a URL include or image, send it to another host: the GHSA-hchf limitation, accepted for 3.17 by the owner. A render made for an MCP key is never served to anyone else, nor the other way round, and an embedded diagram an MCP key's request registered stays restricted whoever fetches it: its hash names the policy and, for PlantUML, is keyed with a server secret (`hash-key` in the diagram cache folder), so it can't be computed from the source. (Someone whose scopes hold the diagram cache folder can read that key and the cached renders; until 3.22 no MCP key could.) The jar runs without `_JAVA_OPTIONS`, `JAVA_TOOL_OPTIONS`, `JDK_JAVA_OPTIONS` and every `PLANTUML_*` or `plantuml.*` variable but `PLANTUML_LIMIT_SIZE` (which only bounds the output) for these renders. `renderDiagram` (`POST /api/render-diagram`, for MCP clients) renders diagram source or a file the caller may read, always on the local jar, never a server, and always under these rules, whoever calls it.

Every other render (browser sessions, insider and machine keys, scoped or not, and share links) runs as before: the jar may read any file the server can, so a scoped insider's diagram can include a file outside their scopes. This is a known limitation, tracked as GHSA-hchf.

PlantUML's own folder allow-list (`plantuml.allowlist.path`) can't narrow this: the jar compares include paths as written, so `..` (even one computed in a preprocessor variable) or a sibling folder whose name starts with a listed one gets past it.

`INTERNET` lets a diagram fetch any URL on ports 80 and 443, including a cloud instance's metadata service: on EC2, require IMDSv2 (token-based metadata), which a PlantUML include can't satisfy.

## Embedded Diagrams in Markdown

Markdown files can contain **inline diagram source** in fenced code blocks. Following the [GitHub convention](https://github.blog/2022-02-14-include-diagrams-markdown-files-mermaid/), code blocks tagged `mermaid` or `plantuml` (also `puml`) are rendered as inline SVG diagrams when the page is displayed.

````markdown
```mermaid
graph TD
    A[Start] --> B{Decision}
    B -->|Yes| C[Do it]
    B -->|No| D[Skip]
```

```plantuml
@startuml
Alice -> Bob: Hello
Bob --> Alice: Hi!
@enduml
```
````

### How it works

Diagram blocks are detected during markdown parsing, replaced with placeholders, and rendered server-side after HTML generation:

- **Mermaid** — rendered via Mermaid CLI (`mmdc`) to SVG
- **PlantUML** — rendered via the same fallback pipeline as `.puml` files (jar → servers → community), with the jar running in the document's folder so relative paths (`!include`, `!import`, `%load_json`, `<img:…>`, `!theme … from`, sprites) resolve there, except for MCP keys (see [PlantUML includes and MCP keys](#plantuml-includes-and-mcp-keys))

Each rendered diagram is cached by its source, plus the document's folder for PlantUML, so the same source in two folders never shares a render. Files a diagram reads are not part of the cache key: editing an included file does not refresh a diagram already rendered (it is also served to browsers as unchanging). Edit the diagram's own source, or clear the diagram cache, to see the change. The server keeps each diagram's source with the diagram cache for 30 days after the document was last rendered, so a page left open keeps loading its diagrams across a server restart.

If rendering fails, the source code is displayed with a small error label.

### Showing source instead of rendering

To display diagram source as a code block (without rendering), use a different language hint:

````markdown
```text
graph TD
    A --> B
```
````

### PDF/DOCX export

Embedded diagrams appear in PDF and DOCX exports as rendered SVGs — what you see in the browser is what you get in the export.

## Directory Archive Export

Directories can be downloaded as ZIP or tar archives. The download dropdown in the header shows both options when viewing a directory, and `GET /api/link-info/*` lists both for insiders.

### Size limit

The `maxZipSizeMb` config setting (default: 100 MB) prevents accidentally archiving enormous directories:

```
maxZipSizeMb: 100,  // Refuse archive for directories larger than this
```

When the total directory size exceeds this limit, the archive options are disabled with a message explaining why, and the export endpoint returns 413. For scoped insiders, only in-scope files count towards the limit.

### What's included

For unscoped insiders, the archive contains the entire directory tree — all files and subdirectories. For scoped insiders (sessions, scoped machine keys, MCP keys and connected apps), entries outside their scopes are omitted, names included. See [Sharing → How scopes are enforced](sharing.md#how-scopes-are-enforced).

## Export for Outsiders

Outsiders (people using share links) can also export files:

- **PDF and DOCX** exports work on shared markdown files
- **Raw download** works on any shared file
- **ZIP/Tar** is not available — directory archive exports require insider access

The share link's authentication covers the export — no additional credentials needed.
