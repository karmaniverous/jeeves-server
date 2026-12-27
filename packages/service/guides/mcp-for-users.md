# Using Jeeves from your AI client (MCP)

Your AI client connects to this server's MCP endpoint, `YOUR_MCP_URL`, and then works on the files you can see here, as you.

**Claude** (claude.ai, Claude Desktop and mobile, Claude Code) connects through this instance's Claude plugins: the **Connect** page in the main menu, under **Claude**, has both as `.zip` downloads, with the steps for a Team or Enterprise Owner, a team member, and one person with or without transcripts, the Claude Code marketplace, and cloud environments. Install one `jeeves-<instance>` plugin for each Jeeves instance you use, and one `jeeves-skills` plugin for all of them. The plugin brings its own connector, so don't add one by hand beside it (remove one you added before). The one exception is a setup without transcripts: a connector added by hand with `jeeves-skills` alone, and no `jeeves-<instance>`. With the current plugin, Claude asks before it saves a conversation to this instance; to have it always or never do so, use **Your transcripts** on the **Connect** page. The plugin's user guide covers each setup in detail, and updating and removing the plugins.

Other clients connect in one of two ways:

- **With your MCP key**: your own client (Cursor, Codex, VS Code, Gemini CLI, Windsurf, …) sends the key. The **Connect** page shows your key and ready-made settings for each client, with your URL and key filled in.
- **Without a key, by signing in** (OAuth): ChatGPT connectors. You sign in to this server and choose what the app may do ([Connecting an app without a key](#connecting-an-app-without-a-key)). This works where the server's operator has turned the authorization server on. The Claude plugin signs in the same way.

## What your key can do

- It acts as **you**: it reaches exactly the files you reach in the browser, to read and to edit, and nothing else. If you can see everything here, that includes the server's own configuration and the secrets in it, so take care with documents you don't trust: one that tricks your AI client could get at them.
- It reaches this server through the MCP tools listed on the Connect page, plus plain HTTP routes for downloading a file (`/api/raw/…`), exporting one as PDF, Word or an image, or a folder as an archive (`/api/export/…`, `/api/mermaid-export/…`, `/api/plantuml-export/…`), and uploading one (`/api/upload/…`).
- It can create, copy, move, rename and delete files and folders within your scopes. These changes are live: everyone who can see the folder sees them at once.
- It can't create share links to give out (only short-lived download links), change settings or reach the runner. Use the browser for those.
- Download links it gets to your files as they are keep working until they expire, even after you rotate your MCP key or revoke your sessions. **Rotate share key** (the key menu) ends them. Links to an export (PDF, Word, ZIP) end with your MCP key.
- Upload links it gets write one file, once, for 15 minutes (unless the owner changed it). Rotating your MCP key or revoking your sessions ends them, and your scopes are checked again when one is used.

## What it does for you

- Browses the drives you can see and reads files as source text.
- Searches the indexed archive, within your scopes.
- Edits files of any size up to the server's text limit (32 MiB unless the owner changed it): it finds the place, reads the lines around it and changes only those, so a large document isn't rewritten to fix a paragraph. It shows you a diff of what it changed.
- Creates, copies, moves, renames and deletes files and folders.
- Sees images and renders Mermaid and PlantUML diagrams.
- Gives you a browser link to any page, and an expiring download link for any file, for a Markdown document as PDF or Word, for a folder as ZIP and for a diagram as an image. In a client with a command line that can reach this server it downloads them itself: just ask, for example "save the plan as a PDF".
- Creates files, small images included, and (in clients with a command line that can reach this server, such as Claude Code) uploads files from your machine, new or replacing one it read: it asks for an upload link and runs `curl -T report.pdf "<upload link>"`, so your key never appears in the command. Hosted chat clients usually can't reach the server from their sandbox; there, it changes text files with edits instead. You can upload from your own terminal with your key:

```bash
curl -T report.pdf -H "Authorization: Bearer YOUR_MCP_KEY" YOUR_SERVER_URL/api/upload/<browse path of the new file>
```

## How to get the most out of it

- **Ask it to search first.** Search finds documents across the archive faster than browsing folder by folder.
- **Name folders as browse paths** (`/d/projects/plan.md`), or give it a filesystem path and let it convert it.
- **Ask for a page link** to see a rendered result (Markdown, diagrams) in the browser.
- **For a change to part of a document, say what to change, not "rewrite the file".** The client then finds the text (search in the file), reads only the lines around it and edits those. If someone else changed the file meanwhile, nothing is written and it reads again.
- **Review before you say go.** Edits, moves and deletes are live, others see them at once, and a delete may not be recoverable. The client asks you before every delete, move or rename; read what it proposes.
- **Give it a scope**, such as one project folder, so it doesn't wander through everything you can see.

## Keep your key safe

**The key is you.** Anyone holding it can do everything above as you.

- Put it in your client's **user-level** settings, an environment variable or the client's own prompt, never in a project file that gets committed (`.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`).
- If it leaks, press **Rotate MCP key** on the Connect page: the old key stops working at once, and every client you connected needs the new one.
- If your browser session may have leaked too, use **Revoke all sessions** in the key menu: it signs you out everywhere else, rotates your MCP key and disconnects the apps you connected without a key.

## Connecting an app without a key

ChatGPT connectors are supported: add a custom MCP server with the address, `YOUR_MCP_URL`, and OAuth as its authentication; each person connects it and signs in as themselves, so everyone works within their own scopes. The Claude plugin's connection works the same way once installed, and so does a Claude connector added by hand (the Connect page's setup without transcripts).

The app sends you to this server's sign-in (Google or an emailed link, as you normally sign in), then to a consent page that names the app, the address its answer goes to and the permission it asks for. **You choose the level**, no higher than the app asked for (`write` unless you pick another):

| Level         | The app may                                                  |
| ------------- | ------------------------------------------------------------ |
| `read`        | See files: browse, read, search, download                    |
| `write`       | Also create and change files, **including overwriting them** |
| `destructive` | Also delete and move files                                   |

`write` is enough to overwrite a file within your scopes, so "not destructive" doesn't mean "can't lose data": an overwritten file can be recovered only from jeeves-watcher's version history, and only in the folders it tracks. It keeps versions in batches, so a change can be lost, and you can't open it from this server: ask the server's owner. Choose `read` for an app that only needs to look. A **read-only** connection still lists every tool; when the app tries one beyond its level, the server answers that the connection lacks that permission, and the app should ask you to reconnect with it. To change the level, connect the app again: the new consent replaces the old connection.

What the app can do is otherwise what your key can do (above): your scopes. If you can see every file here, even a read-only app can read this server's secrets, which are enough to get full access; the page where you approve the app says so. It keeps working without asking again while it uses the connection: a connection unused for 30 days (unless the operator changed it) ends by itself.

**Disconnecting.** The Connect page's **Connected apps** lists every app you connected, with its level and when it last refreshed; **Disconnect** ends one at once, with the download and upload links it was given. **Revoke all sessions** (the key menu) also disconnects every app, as well as rotating your MCP key. Rotating your MCP key doesn't touch the apps.
