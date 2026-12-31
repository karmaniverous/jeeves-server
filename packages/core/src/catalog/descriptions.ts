/**
 * Descriptions of jeeves-server's own (non-standard) catalog entries, keyed by entry name: one wording for every reader of the catalog (OpenAPI, the SDK and any client's catalog-built tools). Pure data.
 *
 * @remarks
 * Each description says what the route does for any caller; text written
 * for one client lives in that client's package (Decision 81).
 *
 * @packageDocumentation
 */

/** Description of each entry, keyed by entry name. */
export const ENTRY_DESCRIPTIONS = {
  health: 'Liveness check: returns { ok: true }, with no downstream checks.',
  authStatus:
    'Check current authentication status. Returns whether authenticated, email, insider status, and key metadata. With check (paths, repeated), also your access level on each: read, write, destructive or null, so you know before you try a change.',
  sendMagicLink:
    'Request a sign-in link by email. Always answers with a verification URL, whether or not the email belongs to an insider.',
  drives: 'List available root drives/labels configured on the server.',
  browse:
    'Get file or directory metadata. For files: size, mtime, content type, rendered HTML availability. For directories: listing of entries.',
  fileContent:
    "Get a file with type-specific handling: Markdown, CSV and diagrams rendered to HTML, other text as is, images and binaries by name. `raw=1` skips rendering. `binary=refuse` answers 415 for a file that is not text, `maxBytes` 413 for a larger file (use downloadLink for either), and `links=1` lists where a Markdown document's links lead. For a large file, `startLine` and `lineCount` return only those lines and `find` lists the lines holding a literal text, each with the sha256 of the whole file for fileEdit.",
  fileWrite:
    "Overwrite the content of an existing file. Insider-only; the file must already exist. Send expectedSha256 (the sha256 fileContent returned) to write only over the version you read: a file changed since answers 409 SERVER_CONFLICT and nothing is written. Answers the new sha256. The server's own config file is loaded at once; one that can't be loaded is still written, and config.error says why.",
  fileEdit:
    "Change parts of an existing text file with ordered find-and-replace edits (literal text, no regular expressions), without sending the rest of it: the way to make a partial change, whatever the size of the file. Find the place with fileContent (find), read the lines around it (startLine, lineCount), then send the edits, at most 100 in one call. Each edit must match exactly count times (default 1), or nothing is written and 400 SERVER_INVALID_REQUEST names the edit and the matches found. Send expectedSha256 (the sha256 fileContent returned): a file changed since answers 409 SERVER_CONFLICT. Answers the new sha256 and a unified diff; dryRun answers the diff and writes nothing. The server's own config file is loaded at once; one that can't be loaded is still written, and config.error says why.",
  fileMutate:
    'Apply a structured mutation to a .md file. Insider-only. Supports: edit-block, delete-block, insert-block, edit-cell, toggle-checkbox.',
  fileCreate:
    'Create a new file, empty or with text (content) or small base64 bytes (contentBase64). Never overwrites: an existing path answers 409 SERVER_CONFLICT. Answers the new browse path, size and sha256.',
  fileUpload:
    'Upload a file: the request body is its bytes as they are (Content-Type application/octet-stream, or none), up to files.uploadMaxMb (default 50 MiB). Without replace it makes a new file and never overwrites: an existing path answers 409 SERVER_CONFLICT. With replace=1 it replaces an existing file, only over the version named by If-Match: <sha256> (or expectedSha256): without it 400, a file changed since 409, nothing written either way. Authenticate with your key, or PUT to a URL from uploadLink with no key (curl -T <file> <url>). Answers the browse path and size, and for a replace the new sha256.',
  uploadLink:
    'Get an expiring signed URL that uploads one file to this path with no key: run curl -T <file> <url> where the file is (a command line that can reach the server). mode create makes a new file (an existing path answers 409 now); mode replace replaces the existing file, only while it still holds the version named by expectedSha256 (left out: the version it holds now; a file changed since answers 409). Each link works once, until it expires (files.uploadLinkTtlMinutes, default 15 minutes); it is checked against your scopes again when used. Use it for binary files and files too large to send in a tool call.',
  directoryCreate:
    'Create a new folder; its parent folder must exist. Never overwrites: an existing path answers 409 SERVER_CONFLICT.',
  pathDelete:
    'Delete a file, or a folder and everything in it. Destructive and may not be recoverable: ask the user first, then call with userConfirmed: true; without it nothing is deleted and the call fails with 428, saying what would go. dryRun: true answers the preview.',
  pathCopy:
    'Copy a file or folder into a destination folder, keeping its name or taking a new one. Never overwrites (409 SERVER_CONFLICT); the copy appears complete or not at all. dryRun: true answers the preview.',
  pathMove:
    'Move a file or folder into a destination folder, keeping its name or taking a new one. Destructive (share links to the old path stop working): ask the user first, then call with userConfirmed: true; without it nothing moves and the call fails with 428. Never overwrites (409). dryRun: true answers the preview.',
  pathRename:
    'Rename a file or folder in its folder. Destructive (share links to the old path stop working): ask the user first, then call with userConfirmed: true; without it nothing is renamed and the call fails with 428. Never overwrites (409). dryRun: true answers the preview.',
  fileImage:
    'Get an image (PNG, JPEG, GIF or WebP) as an image, with its real type, up to mcp.maxImageBytes (default 5 MiB; larger answers 413 SERVER_TOO_LARGE). Any other file answers 415 SERVER_UNSUPPORTED_MEDIA: use downloadLink.',
  downloadLink:
    'Get an expiring download link, signed for you and limited to your scopes: an absolute URL that anyone holding it can fetch, with no key, until it expires (files.downloadLinkTtlMinutes, default 60 minutes). Fetch it with curl, or give it to the user. Without format it downloads one file as it is; format pdf or docx downloads a Markdown document rendered, zip or tar a folder, svg, png, pdf or eps a diagram. The export is made when the link is fetched, so one link gives the latest version until it expires. It works for that path and format alone.',
  guide:
    "The server's guide for agents (Markdown): how to find, read, edit, create, organise and download files, paths, access and errors. Read it before your first file operation.",
  raw: 'Download a file as is, with its own content type. `download=1` always sends it as an attachment.',
  export:
    'Export a Markdown document as PDF or DOCX, or a directory as a ZIP or Tar archive (archives for insiders only).',
  exportCacheClear: 'Clear the export and diagram caches for a given path.',
  exportMermaid: 'Export a Mermaid diagram file as SVG, PNG or PDF.',
  exportPlantUml:
    'Export a PlantUML diagram file as SVG or PNG, or with a local PlantUML jar also PDF or EPS.',
  linkInfo:
    'Query available link types for a path (exists, page URL, raw URL, export links for PDF/DOCX/SVG/PNG).',
  diagram:
    'Get a diagram embedded in a rendered document, as SVG, by its type and cache key.',
  renderDiagram:
    'Render a Mermaid or PlantUML diagram from a file (path) or from source text, as PNG (default) or SVG. PlantUML renders on the local jar only: URL and standard-library includes work, local file includes do not, and a source PlantUML refuses (such an include, a syntax error) is an error carrying the message PlantUML gives. Source size and render time are limited, and an output over the image cap is refused.',
  publicContent:
    'Get one of the public pages of the server (readme, privacy, terms, and mcp-for-users: the guide of the Connect page) rendered as Markdown.',
  share:
    'Sign a share link for a path: a path key, optionally expiring, or a deep share (`depth`, `dirs`). The response reports whether the path is a directory.',
  shareFor:
    'Sign a share link for a path aimed at named insiders: an insider link when every recipient is an insider with access, else an outsider share checked against the outsider policy.',
  contentLink:
    'Pre-computed share link for one of the pinned content pages of the server (privacy, terms).',
  readmeLink: 'Pre-computed share link for the README of the server.',
  resolvePath:
    'Convert an absolute filesystem path to a server browse path and optional public URL.',
  rotateKey:
    'Rotate the key of the calling insider. The old insider key and every outsider link the insider signed stop working.',
  revokeSessions:
    'End every browser session of the calling insider and rotate their MCP key, keeping the calling browser signed in with a fresh session cookie. Target all (insiders with no scopes configured, confirmed with the host name of the instance) ends every insider session and rotates every existing MCP key. Share links and machine keys are untouched. Browser sessions only.',
  mcpKey:
    'The MCP key of the calling insider (or null before it is created), when it was created, and the public URL of the MCP endpoint. Browser sessions only; never cached.',
  mcpKeyCreate:
    'Create the MCP key of the calling insider on first use, or return the existing one. Browser sessions only; never cached.',
  mcpKeyRotate:
    'Rotate the MCP key of the calling insider: every MCP client using the old key stops working until it is given the new one. Sessions, the share key and share links are untouched. Browser sessions only; never cached.',
  grants:
    "The calling insider's connected apps: the OAuth grants they allowed that still count (none idle past its expiry or ended by a session cut-off), each with its client, resource, permission level, when it was connected and last refreshed, and when it expires unless the app refreshes. An empty list when this instance's authorization server is off. Browser sessions only.",
  grantRevoke:
    "Disconnect one of the calling insider's apps: its grant ends at once, with its tokens. 404 for an unknown id, another insider's grant, or when this instance's authorization server is off. Browser sessions only.",
  pathKey:
    'Compute the outsider path key for a path from the machine seed sent in X-API-Key.',
  insiderKey: 'Compute the insider key for the machine seed sent in X-API-Key.',
  search:
    'Semantic search through jeeves-watcher, grouped by file and filtered to the scopes of the caller.',
  searchFacets: 'Search facets from jeeves-watcher, passed through unchanged.',
  receiveEvent:
    'Event gateway webhook receiver: matches a JSON object against the configured event schemas and queues the matching command. A webhook signs with k; an insider sends their MCP key in X-Jeeves-Event-Key instead, which reaches only insider routes and stamps the insider on the event; the Claude plugin sends a transcript with a pass in X-Jeeves-Transcript-Pass, which files that one session. With a pass the answer also says where sharing stands (sharing), and at times brings a new pass.',
  sharing:
    "Ask or set whether Claude session transcripts are kept on this instance, for the person signed in. Without set it only answers where the session stands: on, off, ask (the user has to choose: ask them), wait (the session that started it has no answer yet) or denied (not offered here). With set it changes the session's, the project's or the person's own setting; turning it on needs the user's yes and userConfirmed: true, else 428. When tell is true, tell the user where sharing stands. The ticket is for the Claude plugin's hooks alone. Any permission level may call it.",
  transcriptSetting:
    "Change the calling insider's own setting for keeping their Claude transcripts here (always, never, or ask in each new session), or clear the setting of one of their projects or sessions, which then follows the next one that applies. Where they may not send transcripts, turning it on changes nothing. Answers all their settings. Browser sessions only; never cached.",
  transcriptPass:
    "Trade the ticket from sharing's answer, once and within ten minutes, for a pass: seven days of sending that one session's transcript to /event, in X-Jeeves-Transcript-Pass. It ends earlier when the connection it came from does. For the Claude plugin's hooks.",
  transcript:
    "Send what was said in a conversation the user chose to save here, where the Claude plugin's hooks can't: in a claude.ai project's main chat whose network shuts them off, and anywhere once they failed. Call it only when a note of the Claude plugin asks you to at the end of a turn, with what the file it names holds. It files the messages under the person signed in, or says why nothing was stored. To file your own summary use record. Any permission level may call it.",
  record:
    "File a record of what a working session settled: what was decided, rejected and checked, with an optional Markdown body (at most 64 KiB). It goes to this instance's insider event routes as you, stamped with when the server first saw its recordId; send the same recordId on a retry and the record keeps that time. Needs the write permission, through an MCP key or a connected app. Answers the route that took it (null: none did), the recordId and receivedAt.",
  listEvents:
    'Recent event log entries, newest first: webhook bodies and command results, and the server operation and incident entries (`kind`: key rotations, file operations, export errors, queue incidents). Insiders with no scopes configured; limit capped at 100.',
  systemStatus:
    'The health of every part of this Jeeves instance (server, watcher, Qdrant, runner, meta, OpenClaw gateway): state, version and problems. Insiders with no scopes configured.',
  eventLink:
    "Sign an event gateway webhook URL (/event?k=...) with the calling admin's own key, optionally expiring. Rotating that key invalidates it. Insiders with no scopes configured.",
  oauthStart:
    'Start an OAuth2 authorization code flow; returns the URL to open in a browser.',
  oauthStatus:
    'Check whether valid OAuth2 credentials exist for a provider/account.',
  oauthToken:
    "Get a valid access token for a provider/account, refreshing it when expired (or when refresh=true), with the provider's extra token fields.",
  runnerListJobs: 'List the jeeves-runner jobs (runner GET /jobs).',
  runnerGetJob: 'One jeeves-runner job (runner GET /jobs/:id).',
  runnerListRuns:
    "A jeeves-runner job's recent runs (runner GET /jobs/:id/runs).",
  runnerRunJob: 'Run a jeeves-runner job now (runner POST /jobs/:id/run).',
  runnerEnableJob:
    'Enable a jeeves-runner job (runner PATCH /jobs/:id/enable).',
  runnerDisableJob:
    'Disable a jeeves-runner job (runner PATCH /jobs/:id/disable).',
  runnerStatus: 'jeeves-runner status (runner GET /status).',
  claudeMarketplace:
    "The instance's Claude Code marketplace: its plugin and jeeves-skills, each a version-named zip with its sha256. 404 while the instance serves no plugin.",
  claudeArchive:
    'A plugin zip the marketplace names, served immutable; the previous build stays served for a day after a new one. 404 for any other name.',
  toolsDownload:
    'Download jeeves-tools (an npm package file) or jeeves-admin (the Claude plugin that carries it), for a caller whose scopes allow /jeeves-tools: a browser session, a machine key (as k, or as a bearer token on this route only), an MCP key, a connected app, or a link, which downloadLink makes from the same path (jeeves-tools/jeeves-tools.tgz) and which ends with the credential or the access of whoever made it. A name without a version gives the file served now; a version no longer served answers 404, as does everything while the instance offers none.',
  claudeDashboard:
    'What the Connect page shows the calling insider about Claude: the plugins this instance serves with both zip URLs, the last generation error (or why no plugin is served), and their own transcripts: their folder under claude.transcriptRoot, when their newest claude-transcript event ran, and their settings for keeping them; for a caller with access to /jeeves-tools, also jeeves-admin and jeeves-tools with the addresses of both files; for an admin, also the ignored settings the config file still holds. Browser sessions only; never cached.',
} as const;
