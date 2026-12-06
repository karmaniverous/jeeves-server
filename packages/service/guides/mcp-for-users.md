# Using Jeeves from your AI client (MCP)

Your MCP key connects your own AI client (Claude Code, Cursor, Codex, VS Code, Gemini CLI, Windsurf, Claude Desktop, …) to this server's MCP endpoint, `YOUR_MCP_URL`. The client then works on the files you can see here, as you. The **MCP** page in the main menu shows your key and ready-made settings for each client, with your URL and key filled in.

## What your key can do

- It acts as **you**: within your scopes, and within the instance's MCP fence, which keeps every MCP key away from the server's own configuration and other administrative files, even if you can reach them in the browser.
- It reaches this server through the MCP tools listed on the MCP page, plus two plain HTTP routes: downloading a file (`/api/raw/…`) and uploading one (`/api/upload/…`). Nothing else.
- It can create, copy, move, rename and delete files and folders within your scopes. These changes are live: everyone who can see the folder sees them at once.
- It can't create share links to give out (only short-lived download links to one file), export documents, change settings or reach the runner. Use the browser for those.
- Download links it gets keep working until they expire, even after you rotate your MCP key or revoke your sessions. **Rotate share key** (the key menu) ends them.
- Upload links it gets write one file, once, for 15 minutes (unless the owner changed it). Rotating your MCP key or revoking your sessions ends them, and your scopes are checked again when one is used.

## What it does for you

- Browses the drives you can see and reads files as source text.
- Searches the indexed archive, within your scopes.
- Edits files of any size up to the server's text limit (32 MiB unless the owner changed it): it finds the place, reads the lines around it and changes only those, so a large document isn't rewritten to fix a paragraph. It shows you a diff of what it changed.
- Creates, copies, moves, renames and deletes files and folders.
- Sees images and renders Mermaid and PlantUML diagrams.
- Gives you a browser link to any page, and an expiring download link for anything it can't read as text (PDFs, Office documents, archives).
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
- If it leaks, press **Rotate MCP key** on the MCP page: the old key stops working at once, and every client you connected needs the new one.
- If your browser session may have leaked too, use **Revoke all sessions** in the key menu: it signs you out everywhere else and rotates your MCP key.

claude.ai and ChatGPT web connectors are not supported: they need OAuth and connect from the vendor's cloud.
