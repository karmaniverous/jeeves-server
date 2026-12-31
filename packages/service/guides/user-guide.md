# User Guide

Welcome! This guide covers everything you need to know about using the file browser and document server.

Your experience depends on how you access the server:

- **[Insiders](#insider-experience)** — Authenticated users with a Google or email login. Full access to browsing, [search](#search), [sharing](#sharing), [exports](#downloads--exports), and [key management](#key-rotation).
- **[Outsiders](#outsider-experience)** — Recipients of a share link. Read-only access to the specific file or directory that was shared with you, plus [exports](#downloads--exports).

---

## Signing In

You can sign in using one of the available methods shown on the login page:

- **Google** — Click the Google button to authenticate with your Google account.
- **Email (Magic Link)** — Enter your email address. You'll be redirected to a verification page, and a one-time code will be sent to your inbox. Enter the 8-character code on the verification page to sign in, or click the magic link in the email directly. The code and link expire after 10 minutes.

Your administrator determines which sign-in methods are available. If you only see a message about an API key, contact your administrator for access.

After signing in, you'll be redirected to the page you were originally trying to reach.

---

## Insider Experience

Insiders have full authenticated access to the server. After [signing in](#signing-in), you can browse files, search documents, create share links, and export content.

### Browsing Files

The **file browser** is your home screen. Navigate through directories by clicking folder names. Click any file to view its contents. Use the breadcrumb trail in the header to navigate back up.

In a folder:

- **Sort** by clicking a column header (Name, Type, Size, Modified); click it again for the other order. Folders always come first.
- **Filter** with the box above the list (names containing the text, ignoring case) and the type menu (folders, files, or one file type the folder holds; choose the chosen type again to show everything).
- **Scroll**: large folders load in batches as you scroll down; **Load more** at the bottom does the same. The header row stays in view.
- The sort and filters are part of the page's address, so a copied link opens the same view, and **Back** from a file returns you to the same place in the list.

Shared folder views work the same way.

### Supported File Types

| Type | Extensions | Rendering |
| --- | --- | --- |
| **Markdown** | `.md`, `.markdown`, and text files jeeves-watcher renders as Markdown | Full formatting, [table of contents](#table-of-contents), embedded [diagrams](#diagrams); front matter shown without the reserved `jeeves` key; the browser tab and shared-link previews show the front-matter `title` (else the file name) |
| **Code** | `.ts`, `.js`, `.py`, `.json`, etc. | Syntax highlighting with line numbers, copy and word-wrap toggle |
| **CSV** | `.csv` | Formatted tables |
| **SVG** | `.svg` | Interactive pan-and-zoom viewer |
| **Mermaid diagrams** | `.mmd` | Rendered flowcharts, sequence diagrams, Gantt charts, etc. |
| **PlantUML diagrams** | `.puml`, `.plantuml`, `.pu` | Rendered UML, architecture, and component diagrams |
| **Images** | `.png`, `.jpg`, `.gif`, `.webp` | Displayed inline |
| **Other files** | — | Available for [download](#downloads--exports) |

### View Modes

For files that support rendering (Markdown, CSV, SVG, diagrams), you can toggle between:

- **Rendered** — Formatted output with full styling.
- **Raw** — Source text with syntax highlighting.

Rendered views are sanitized: raw HTML in a document, CSV and diagram or SVG files show without script, event handlers, forms, embedded frames or SVG `foreignObject`, whoever opens them. Formatting, tables, images, links, task checkboxes and diagrams are unaffected. A raw HTML, SVG or XML file opened on its own (`/api/raw/…`) displays but runs no script.

A table wider than its page scrolls sideways within it.

### Code Block Toolbar

All code blocks (in both rendered and raw views) display a hover toolbar with two controls:

- **Copy** — Copies the block content to clipboard. Shows a green checkmark on success.
- **Word Wrap** — Toggles line wrapping on/off. Plain text files (`.txt`, `.log`, `.csv`) default to wrap on; code files default to wrap off.

Use the tab bar below the header to switch views.

### Table of Contents

Markdown files with headings display a **table of contents** sidebar. On mobile, tap the TOC button in the tab bar to toggle it. Click any heading in the TOC to scroll directly to that section.

### Prose Width

Adjust the reading width of rendered Markdown using the width toggle in the tab bar. Three settings are available: narrow, medium, and wide.

### Diagrams

Diagrams can appear as standalone files or embedded in Markdown documents.

**Standalone diagrams** (`.mmd`, `.puml`) are rendered with an interactive viewer that supports pan and zoom.

**Embedded diagrams** are written in fenced code blocks within Markdown files:

````markdown
```mermaid
graph TD
    A[Start] --> B[End]
```

```plantuml
@startuml
Alice -> Bob: Hello
@enduml
```
````

Both Mermaid and PlantUML are supported. Embedded diagrams are rendered inline alongside the surrounding text.

### Search

Use the **search** button in the header (or press `Ctrl+K` / `Cmd+K`) to search across all indexed documents. Results are ranked by relevance and show matching text snippets.

Search supports filters for domains, authors, and other metadata when available. Search is only available to insiders.

### Sharing

Insiders can create links to share files or directories with [outsiders](#outsider-experience) — people who don't have an account.

#### Creating Share Links

1. Click the **link** icon in the header bar.
2. Configure sharing options:
   - **Expiry** — How long the link remains valid.
   - **Depth** (documents only) — How many links the outsider may follow from the shared document (each link, or each entry opened in a directory reached that way, uses one level). With no depth, a shared document opens on its own.
   - **Include directories** (`dirs`, documents only) — Whether links to directories may be followed.
3. Copy the generated link.

For a directory, the menu offers only the expiry: a directory shared from the UI is a plain tree share, covering every file below it. Deep directory shares (with a depth or `dirs`) are available through the API (`POST /api/share`) and the OpenClaw plugin (`server_share`); see [Sharing](sharing.md#deep-shares-depth-and-dirs).

Share links are cryptographically signed and cannot be guessed. Each link is scoped to the specific path and sharing options you selected.

#### Share Link Scope

Your administrator may configure an **outsider policy** that restricts which paths can be shared externally. If a path is blocked by policy, the share dialog will indicate this.

### Inline Editing

Insiders can edit Markdown and text files directly in the browser:

1. Switch to the **Raw** tab.
2. Click the **Edit** button.
3. Make your changes in the code editor.
4. Press `Ctrl+Enter` to save, or click Cancel to discard.

Undo/redo buttons appear in the tab bar after edits are saved. An undo or redo that would erase another change to the file, somebody else's or your own (such as a checkbox you ticked since), is refused, and the page says why.

A task checkbox in the rendered view is saved when you click it. If another task has taken its place since you opened the page, nothing is changed: the box goes back, the page says why and shows the file as it is now.

### Managing Files and Folders

Insiders can create, rename, copy, move and delete files and folders within their access scopes:

- **New file** and **New folder** sit above a folder's listing. Nothing is ever overwritten: if the name is taken, the dialog offers a free one.
- Each row of a listing has a **⋮** menu, and a file's page has buttons, for **Rename**, **Copy**, **Move** and **Delete**.
- **Copy** and **Move** open a folder picker that shows only the folders you may reach. If the name is taken in the destination, the dialog offers a free one, such as "report (copy).md".
- Every operation first shows what it will do: how many items and how much data, that share links to the old path stop working, and that search re-indexes what moved. Nothing happens until you confirm.

> ⚠️ A delete may not be recoverable: there is no way to restore deleted items from the server yet.

### Folders You May Only Read

You may have been given a folder or file to read and not to change. The page then leaves out what you can't do there: no **Edit**, no block controls, no **New file**, and checkboxes can't be ticked. **Copy** stays, since you can put the copy where you may write. In a folder where you may change files but not delete them, **Rename**, **Move** and **Delete** are left out.

The **Runner** page works the same way: its buttons, or the whole page, are missing if you may not use them. Ask the person who runs the server if you need more.

### Key Rotation

Your access key is used to generate [share links](#sharing). If you need to invalidate all your existing share links (e.g., if a link was shared with the wrong person), you can **rotate your key** from the account menu.

> ⚠️ Key rotation is permanent and cannot be undone. All share links you've previously created will stop working.

### Using Jeeves from your AI client (MCP)

Signed in with the browser, open **Connect** (the plug icon in the header, or the account menu on a narrow screen). It has a tab for each kind of client, and beside them what applies to all.

- **Claude:** the zips of this instance's plugin and `jeeves-skills`, which bring the connection with them, so Claude needs no key or connector from you; **Saving your conversations** (always, never, or asked each time; which projects and conversations are set otherwise; when your last one arrived, and a link to their folder); and the setup for your plan or place, Claude Code and cloud environments among them.
- **Other AI clients (MCP):** the server's address and your personal MCP key, created the first time you open the page and shown masked (**Reveal** shows it, and the copy button copies it), with ready-made settings for Cursor, VS Code, Codex CLI, Gemini CLI, Windsurf and curl, filled in with both, and how to connect ChatGPT without a key. The **MCP user guide** it links to says what the key can and can't do, how to get the most out of it and how to keep it safe.
- **For every client:** the apps you connected, this instance's version and health, and the tools your client gets.

The key is you: keep it in your client's user-level settings, never in a project file that gets committed. If it leaks, press **Rotate MCP key**: the old key stops working at once and every client you connected needs the new one. **Revoke all sessions** (key menu) also rotates it, and its dialog then points you to the Connect page for the new key.

---

## Outsider Experience

Outsiders access the server through a [share link](#sharing) created by an insider. No sign-in is required.

### What You Can Do

- **View** the shared file or directory (depending on the link's [scope](#share-link-scope)).
- **Navigate** within shared directories (if directory listing was enabled in the share), including by following links in a document to other files the share covers.
- **Download** the shared content — see [Downloads & Exports](#downloads--exports).
- **Toggle** between light and dark themes.

### What You Can't Do

- [Search](#search) across documents.
- [Edit](#inline-editing) files.
- Create [share links](#sharing) of your own.
- Access any path outside the scope of your link.

### Link Expiry

Share links may have an expiry date set by the insider who created them. Expired links will no longer grant access. If you need continued access, ask the person who shared the link to create a new one.

---

## Downloads & Exports

Click the **download** icon in the header to access export options. Available formats depend on the file type:

| Source                       | Available Exports        |
| ---------------------------- | ------------------------ |
| Markdown documents           | PDF, DOCX, Raw download  |
| Directories                  | ZIP archive, Tar archive |
| Diagrams (Mermaid, PlantUML) | SVG, PNG                 |
| Any file                     | Raw download             |

Both [insiders](#insider-experience) and [outsiders](#outsider-experience) can download and export content they have access to.

---

## Keyboard Shortcuts

| Shortcut           | Action                                 |
| ------------------ | -------------------------------------- |
| `Ctrl+K` / `Cmd+K` | Open [search](#search) (insiders only) |
| `Ctrl+Enter`       | Save when [editing](#inline-editing)   |

---

## Getting Help

If you need help with access, permissions, or configuration, contact your administrator or your AI assistant. Your assistant can help with tasks like setting up integrations, managing user access, and troubleshooting.

### Further Reading

These guides are written for server administrators but may be useful as reference:

- [Setup & Configuration](https://docs.karmanivero.us/jeeves-server/documents/Service_Guides.Setup___Configuration.html) — Installation, auth modes, JSON config, named scopes, and config reference.
- [Insiders, Outsiders & Sharing](https://docs.karmanivero.us/jeeves-server/documents/Service_Guides.Insiders__Outsiders___Sharing.html) — The access model, HMAC key derivation, expiring links, and key rotation.
- [Exporting & Downloads](https://docs.karmanivero.us/jeeves-server/documents/Service_Guides.Exporting___Downloads.html) — PDF, DOCX, SVG, PNG, and ZIP export.
- [Event Gateway](https://docs.karmanivero.us/jeeves-server/documents/Service_Guides.Event_Gateway.html) — Webhook receiving, JSON Schema matching, and durable queue processing.
- [Deployment](https://docs.karmanivero.us/jeeves-server/documents/Service_Guides.Deployment.html) — Running as a service, reverse proxy setup, HTTPS, and updates.
- [API & Integration](https://docs.karmanivero.us/jeeves-server/documents/Service_Guides.API___Integration.html) — Endpoint reference, share link generation, and AI assistant usage.
