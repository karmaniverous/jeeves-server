# Changelog

All notable changes to this project will be documented in this file.

## [3.23.1] - 2027-01-01

### 🚀 Features

- A block edit answers the file's version before and after it (#450)

### 🐛 Bug Fixes

- *(service)* Show each person the right roots when roots lie inside each other
- *(service)* Apply the scopes alike in listings, archives and shares
- *(service)* Apply a deny below the top folder of a root at /
- Refuse an undo that would erase a change, put back an unsaved checkbox (#450, #451)
- Checkboxes and block edits follow the article that is shown
- A click on a checkbox outlives a tab switch, and a late file is dropped
- A save that hangs on one file holds back no other file's ticks
- Ctrl+Shift+Z redoes, also when the browser sends a capital Z
- A tick is refused when another task has taken its place
- A link definition before a task isn't taken for its line

### 🔨 Refactoring

- Remove unused exports and unchecked type assertions

### 📚 Documentation

- Don't name tests that are gone
- Say when an undo is refused (#450)

### 🧪 Testing

- Keep only tests with a harm and a bug of their own
- Drop tests that catch nothing of their own, repair three
- Cover the bugs the review found uncaught
- Drop two rows that another test covers
- A folder loaded in batches gives every row once
- Move away the row that the cursor stands on

### 🎨 Styling

- Format resolvedScope.ts

### 🔧 Build & CI

- Write openapi.json and the API reference in the build

## [3.23.0] - 2026-12-28

### 🚀 Features

- Limit the size of the server's log file
- Ask people before keeping transcripts, and take them with a short-lived pass
- *(service)* Let people set on the Connect page whether their transcripts are saved
- *(claude)* Send the conversation with a pass, to the chosen instance alone
- *(claude)* Tell nobody to set a key or variables for transcripts any more
- *(client)* Make the Connect page a dashboard
- Save a project's main chat through the connector

### 🐛 Bug Fixes

- Rotate the log daily only, and never stop the server over it
- Keep one plain log wherever dated files can't be made
- *(service)* Keep nothing of a session whose person may not send
- *(service)* Keep a person's off for a chunk without a session, and file on when activity can't be noted
- *(service)* Save the transcript setting by its button alone, and say what applies
- *(service)* Keep the marked transcript choice and its message true to the setting
- *(service)* Leave a transcript choice that is marked but not saved
- *(claude)* Take an earlier setup's key out only where nothing needs it
- *(claude)* Say whose key an environment holds, and which variable may stay
- *(claude)* Have everyone sign in before an environment's key goes
- *(client)* Answer the review of the Connect page
- *(client)* Answer the second review of the Connect page
- Keep a main chat's turn whose send failed, and stop asking in vain
- Have Claude send a project's main chat itself, and what the hooks can't
- Keep the fallback going, and what other sessions said
- Let the network a main chat is in decide who sends it
- Settle what happens while the network is tried or files are written

### 🔨 Refactoring

- *(service)* One module for who sends to /event, and a refusal that says why
- *(client)* Share the download link, and announce error banners

### 📚 Documentation

- *(client)* Say on the Connect page that hooks need no Node setup
- *(service)* What a key, a damaged settings file and an older jeeves-scripts-core mean for transcripts
- *(service)* Say which setting counts for a transcript sent with a key
- *(claude)* Name the sign-in everywhere a key's removal is described
- *(service)* Say what still applies when a variable or a key is kept
- Describe the dashboard Connect page, and drop the setup without the plugin
- A project's main chat isn't saved, its threads are; offer a record there

### 🧪 Testing

- *(service)* Record the wire baseline from 3.22.1 and start the list of changed replies for 3.23
- Count the new tool on the Connect page, and tidy its guides
- Stop pinning the upgrade notes' wording and the number of tools
- *(service)* Close the gaps a mutation check found in transcript sharing
- Drop tests that repeat a declaration, and compare the instance's address with the plugin's
- *(service)* A chunk without a session names none in the queue
- Take the Connect page's headings and tool texts from their source
- Take the OAuth scope texts from the permission words
- *(service)* Give each queued command its own file
- *(client)* Check the expander's state, the health pill and who gets System status

### 📦 Dependencies

- *(deps)* Take @karmaniverous/jeeves-server-core 0.12.0-0, @karmaniverous/jeeves-server-mcp 0.7.0-0, @karmaniverous/jeeves-server-sdk 0.9.0-0

### 💼 Other

- Update peer range

## [3.22.1] - 2026-12-26

### 🐛 Bug Fixes

- *(service)* Let the plugin package alone say which services it supports
- Clear two lint errors and test that a package needs a version
- *(service)* Show every picture in a DOCX and keep table cell text on one line
- *(service)* Export a DOCX with any number of pictures, and SVGs without a size
- *(service)* Never put a picture's sent type in the HTML of a DOCX
- *(service)* Export a DOCX whose pictures pass what a string can hold

### 📚 Documentation

- Allow the server's install script, which npm 12 blocks
- *(service,openclaw)* Say what a server without the PlantUML jar can't do
- *(service)* Agree on which PlantUML jar is used, and when servers are

### 🧪 Testing

- *(service)* Count every showing of a picture in a DOCX

## [3.22.0] - 2026-12-26

### 🚀 Features

- Rename the MCP page to Connect, at /connect (#413)
- *(service)* Warn an insider without scopes on the app approval page
- MCP access follows each insider's scopes, and mcp.scopes is retired
- *(claude)* Contracts for the jeeves-admin plugin and claude.admin
- *(core)* Config write, apply and dashboard replies say what isn't in effect
- *(service)* Config changes load without a restart
- *(service)* Print styles can read the document's front matter and title
- Offer jeeves-tools and jeeves-admin to those with access
- *(service)* Show jeeves-admin and its install command on Connect
- *(service)* List jeeves-admin with the plugins on the Connect page
- *(service)* Let an MCP key download raw files and exports
- *(service)* Signed download links to exports
- *(service)* Render exports within the scopes of the person who asks

### 🐛 Bug Fixes

- *(service)* Build the entry that the system service starts
- *(service)* Scroll a wide Markdown table inside its card (#407)
- *(service)* A config file's syntax error never carries the file's text
- *(service)* A config write names its version, is logged, and a held file is read again
- *(client)* The editor saves over the version it opened, and says when a save fails
- *(client)* A save names the version the editor opened, waits its turn and says what came of it
- *(service)* The watch lets a file made again settle; an apply on a broken file doesn't log its text
- *(client)* The editor keeps the version its text came with, and closes only once all of it is saved
- *(client)* The editor stays, hidden, on the other tab, so a save's outcome and its text aren't lost
- *(client)* The editor's loading label stays on its own tab
- *(client)* Hover controls follow a table scrolled as soon as they show
- *(service)* A line break in the first heading is a space in the title
- Let the service and openclaw be released with today's packages
- *(service)* Take only bare file names from a cached build's record
- *(service)* Name cached builds by their digest only
- *(service)* Keep a contents click on its heading when the page renders again
- *(service)* Leave the reader's scrolling alone when the heading is in place
- *(service)* End the install once the PlantUML jar is downloaded
- *(service)* Survive a PlantUML download that breaks off
- *(service)* Download the PlantUML jar with fetch
- *(service)* Let a failed PlantUML download end by itself
- *(service)* End at once when the PlantUML jar can't be written
- *(service)* Open each download link for whoever holds it, on its own route
- *(service)* Name an unreachable watcher when a link to an export is asked for
- *(service)* Keep refusals out of caches, and ask the watcher only about documents
- Fixed peer dep range

### 🔨 Refactoring

- Fix what the shared lint rules find
- *(client)* Move the search shortcut into its own hook
- *(service)* Remove an unused reading of watcher errors
- *(service)* Wrap wide tables on one condition, and test the hover controls' scroll (#407)
- *(service)* ReloadConfig answers why the file can't be loaded
- Error statuses come from core alone

### 📚 Documentation

- Correct three comments, and find the released packages by their config
- Describe the diagram endpoint's hash as the cache key it is
- *(service)* Name the Connect page in the standalone page's comment (#413)
- Describe MCP access by scopes in the guides, the MCP guide and the access diagram
- *(service)* Skip mcp.scopes when upgrading straight to 3.22, and who can read the hash key
- *(service)* Bring three comments in line with MCP access by scopes
- *(service)* Point upgraders to the 3.22 access change before they install
- *(service)* Mark the MCP fence in the 3.17 guide as removed in 3.22
- *(service)* Regenerate the API reference
- Another grantDir turns the authorization server off; 3.22 loads the OpenClaw slice by itself
- *(service)* The running-header example wraps long titles
- *(service)* The print-style example starts page 1 at the margins
- *(service)* How to offer jeeves-tools, and who gets it
- Who can replace the offered files, what ends their links, and consumer keys
- What a deny costs a machine key, and which links a rotation ends
- *(service)* The whole pattern that closes the build folders, and which links a rotation ends
- *(service)* Which plugin versions the service takes, without its range
- *(service)* Name whose links a rotation ends in the key dialogs
- *(mcp)* Name export links in the tool table and the skill
- *(service,mcp,sdk)* Name every header and entry an MCP key downloads with
- *(service,mcp)* Name what changes for exports and download links in 3.22
- *(service)* Say which images a DOCX holds

### 🧪 Testing

- Leave test timeouts to the shared preset, and wait longer under load
- Cover non-string facet values and empty forwarded headers
- *(service)* Measure the web client's coverage again
- Check every package's required release siblings
- *(service)* Run the path and plugin tests on Windows CI
- *(service)* Record the wire baseline from 3.21.0 and start the 3.22 migration guide
- *(service)* The header, menu, breadcrumbs and tab title say Connect (#413)
- *(service)* The Revoke all sessions texts name the Connect page (#413)
- *(service)* Pin the retired settings in the config replies, and name them in the guide
- *(service)* Place a JSON error by the error, not the text before it
- *(service)* An apply on an unreadable config file logs the reason as it is
- *(client)* The editor's loading label stays on its own tab
- *(service)* A document that nearly fills its page prints as one page
- *(service)* Hold config replies to the recorded settings, not to a hash
- *(service)* Run server tests in Node, and print only failing tests' output
- Remove tests that repeat a declaration, a copy or another test
- *(service)* Every wire departure is replayed by one test
- *(service)* Links bound to their grant, previous builds after a restart
- *(service)* No cached build may name a folder outside its cache
- *(service)* Drop assertions that only repeat the page's text and defaults
- *(service)* The jeeves-tools tests on Windows, where the drives are the roots
- *(service)* Skip the PDF print tests where no Chromium is installed
- *(service)* Serve the PlantUML URL include locally
- *(service)* Cover images from another origin and links asked for without the watcher

### ⚙️ Chores

- Move onto @karmaniverous/repo-tools
- Upgrade repo-tools to 0.4.2

### 📦 Dependencies

- *(deps)* Move every package to @karmaniverous/jeeves 0.18.0
- *(deps)* Take repo-tools 0.3.2, with its 30-second test limits
- *(deps)* Take @karmaniverous/jeeves-watcher-sdk 0.7.0
- *(deps)* Take @karmaniverous/jeeves-server-core 0.11.0-0, @karmaniverous/jeeves-server-mcp 0.6.0-0, @karmaniverous/jeeves-server-sdk 0.8.0-0

### 💼 Other

- Merge main (running headers in PDFs) into config reload

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019XYVnG83KH8KW4Ca29Ed9e
- Updated dependencies
- Merge commit '8949d8f' into feature/connect-jeeves-admin
- Merge main into bugfix/pdf-tests-without-browser

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019XYVnBsycY8A6bPDQ5Ej6r
- Updated service deps

## [3.21.0] - 2026-12-21

### 📚 Documentation

- *(claude)* A project's main thread doesn't run on the Default environment

### 📦 Dependencies

- *(deps)* Update dependencies within peer constraints; jeeves 0.17.2, watcher-sdk 0.6.0, rollup 5

### 💼 Other

- Updated core
- Updated sdk
- Updated mcp

## [3.20.3] - 2026-12-16

### 📚 Documentation

- Highlight that a Claude plugin package release needs no server release
- Named operator procedures for updating the general skills and the Claude plugin
- Tighten the update procedures after review
- Cloud setup script needs no edit on update; name the 3.20.0 cap
- Wording of the cloud container and 3.20.0 notes
- Give the CLI update command for an existing cloud container
- State a cloud environment's four settings as one checklist
- Name the shared secret's insider everywhere, and the skill's exception

## [3.20.2] - 2026-12-16

### 📚 Documentation

- *(service)* Set every kind of Claude user up from the MCP page
- Highlight that new general skills ship with a jeeves update and a restart
- *(service)* Answer the independent review of the MCP page's Claude setup
- Answer the second review of the Claude setup
- Put the update rule before the skills-only exception; jeeves-status in chat

## [3.20.1] - 2026-12-15

### 🐛 Bug Fixes

- *(service)* Admit every later plugin release; the package's jeevesServer range decides

### 📚 Documentation

- *(service)* Install the current plugin package; the peer range has no upper bound

### 🧪 Testing

- *(service)* Pin pre-releases at the peer range's floor; say what to install on 3.20.0

## [3.20.0] - 2026-12-15

### 🚀 Features

- Insider event routes and X-Event-Key at /event
- *(service)* Retry failed commands on insider routes
- Server_record files a record to the insider routes
- *(service)* Serve active raw content unsandboxed under trusted paths
- *(service)* Name the instance in the MCP text and serve its orientation
- *(service)* Generate and serve the Claude plugin
- *(service)* Skip the plugin's range checks for the checkout's own package
- The MCP page becomes the dashboard (S4)
- *(claude)* Add the hook foundation
- *(claude)* Ground sessions, remind to search first, and guard tool calls

### 🐛 Bug Fixes

- *(service)* Capture the wire baseline from 3.19.0 by default
- Answer the independent review of insider routes and server_record
- *(service)* Answer the follow-up review of the review fixes
- *(service)* Decide raw trust on the file read, and never under no root
- Refuse exclusions in raw.trustedPaths and say globs match without case
- *(service)* Resolve the real path only for a trusted spelling, failing closed
- *(service)* Refuse a pre-release of a range's upper bound
- *(service)* Keep one plugin cache per event queue file
- Answer the independent review of plugin generation
- *(service)* Answer the follow-up review of plugin generation
- *(service)* 404 only a missing zip, and send its length
- Index each insider's newest run instead of reading the whole event log
- The generation error's message goes to admins only
- The Claude section shows even when the MCP key fails to load
- The contents list follows the sections shown, and a refusal shows once
- One event log index, rebuilt when the log path changes
- Hide the dashboard sections only for a refusal for want of a session
- *(service)* Map the claude package root to its source for tsc and typedoc
- *(client)* Name the MCP page's two URL copy buttons apart

### 🔨 Refactoring

- *(service)* Drop equivalent record-id code found by mutation checks
- *(client)* One confirmation-dialog hook for Rotate and Disconnect
- *(client)* Rename the dialog hook's state type; pin the list after a failed reload

### ⚡ Performance

- *(service)* Stream the plugin zips

### 📚 Documentation

- Operator guide covers the transcript routes and the network secret
- The user guide describes the MCP page as the dashboard

### 🧪 Testing

- *(service)* Close coverage and mutation gaps in plugin generation
- *(service)* Fail the zip open the same way on every platform
- Pin the dashboard's served and error fields
- Pin the session refusal on the key alone, and wait for the dashboard's rejection
- *(service)* Resolve the claude package root to its source in Vitest
- *(client)* Disconnect while running, after a 404, on a network failure
- *(service)* Link folders as junctions so tests pass on Windows
- *(service)* Resolve linkFolder's target and tag its module doc

### 🎨 Styling

- *(service)* Sort imports and brace a void arrow in the queue tests

### ⚙️ Chores

- Re-record the wire baseline from 3.19.0
- Move every package to @karmaniverous/jeeves ^0.17.0

### 💼 Other

- Updated core
- Updated sdk
- Updated mcp

## [3.19.0] - 2026-12-08

### 🚀 Features

- *(service)* OAuth protocol module for the authorization server
- *(core)* Authorization-server config, permission levels, resources and grant schema
- *(service)* Grant store, opaque tokens, refresh rotation and the sweep
- *(service)* /mcp accepts any origin by default and answers CORS
- Access tokens as bearer identities, held to resource and level; grant entries and authStatus.via
- *(service)* Relax the loopback port for localhost redirect URIs
- *(service)* Pending requests, codes, clients, discovery and the challenge
- *(service)* The authorization server's routes
- *(service)* The challenge, session revocation and links bound to grants
- *(core)* Ship KNOWN_CLIENTS and clients.known
- *(service)* Accept a client document that lists none among its methods
- *(service)* Admit known clients and log every authorize client
- *(service)* Name why a client metadata fetch failed in the service log
- *(client)* Connected apps and key-less connections on the MCP page

### 🐛 Bug Fixes

- *(service)* CIMD fetch's time cap also stops a stalled body read
- *(service)* Never echo an odd parameter name into an OAuth error
- *(service)* CIMD time cap holds when it fires before the body read
- *(service)* Never wait on a body's cancel in the CIMD fetch
- *(service)* CIMD time cap holds whatever the transport does
- *(service)* Racing consents for one connection leave one grant
- *(service)* Grants lists only grants that still count
- *(core)* Refuse mcp.allowedOrigins entries no Origin can match
- *(core)* Accept extension ids as spelled; refuse null and opaque-scheme wildcards
- *(service)* A code issued before a session cut-off makes no grant
- *(service)* A refresh reply's scope keeps offline_access
- *(service)* An unlisted client is refused as notAllowed, whatever its redirect
- *(service)* Every token reply names offline_access
- *(service)* The authorize parser names the client_id it accepted
- Say which links outlive Revoke all sessions and a rotated key

### 🔨 Refactoring

- *(service)* One OAuth text pattern; simpler loopback match
- *(service)* One form for a grant file skipped on a read error
- *(service)* One OAuth test fixture, one loopback rule, one 404 text
- *(service)* Share the code-exchange test helper and one refusal type
- *(service)* One refusal type for the authorize log line

### 📚 Documentation

- *(client)* Drop the knip reason from the React harness comments
- *(service)* What turning the authorization server off by a reload does
- *(service)* Retire the comments that waited for row S2
- *(service)* Say which sources reach resolveClient's source lookup
- *(service)* Guides for the authorization server and connected apps
- *(service)* Restore the generated API reference
- *(service)* Qualify recovery, grant_reused and the always-there list
- *(service)* No promise of recovery; the dialog line in the migration guide
- *(service)* Fix the always-there sentence and shorten the recovery note
- *(service)* Say which download links Revoke all sessions leaves

### 🧪 Testing

- *(service)* Boundary test sees side-effect and dynamic imports
- *(service)* Pin repeatedParam's naming rule
- *(service)* Fold a duplicate time-cap test into the discard test
- *(service)* A zombie child counts as killed in the eventCommand test
- *(service)* Cover refresh races, the sweep's count and a grant gone mid-request
- *(service)* Grant listing and sweep tests take their times from the clock
- *(service)* Correct when DOMPurify returns null for unparsable input
- *(service)* The authorization server end to end, with a scripted client
- *(service)* Cover the authorization server's last branches
- *(service)* Kill the mutants the security checks let live
- *(service)* Use the shared requestIdOf in the OAuth page tests
- *(service)* The authorize parser names the client for a repeated redirect_uri
- *(service)* Cover the client log line before parsing and with no client_id
- *(service)* Build the grantDir browse path per platform

### 🔧 Build & CI

- *(service)* Add @modelcontextprotocol/core as a direct dependency
- *(service)* Knip from a package directory uses the root config
- Move every package to @karmaniverous/jeeves ^0.14.0
- *(service)* Dompurify 3.5.1, failing closed on input it can't parse

### 📦 Dependencies

- *(deps)* Patch and minor updates

### 💼 Other

- Updated core
- Updated sdk
- Updated mcp

## [3.18.1] - 2026-12-07

### 🚀 Features

- *(client)* Folder listing toolbar on one row

## [3.18.0] - 2026-12-06

### 🚀 Features

- *(service)* One write helper, a lock on the real path and an orphan sweep
- *(service)* FileWrite goes through the write path and logs file_written
- *(service)* Block edits go through the write path and log file_block_edited
- *(service)* Temporary siblings are unreachable (Decision 118)
- Partial reads, find and fileEdit over the API and MCP (#358)
- FileEdit takes at most 100 edits (Decision 121)
- Upload replace and upload links (#359)

### 🐛 Bug Fixes

- *(client)* Document pages show the caller's real header (#356)
- *(client)* The MCP user guide is its own document page (#356)
- *(client)* The MCP page has the document pages' layout (#356)
- *(client)* The MCP page reads as a document (#356)
- *(client)* The MCP page's snippet uses the site's code viewer (#356)
- *(client)* Review findings on the shared controls (#356)
- *(service)* The MCP fence covers the write path's temporary files of the config
- *(service)* Review findings on the write path
- *(service)* Lock one path when a file's spelt and real paths are the same
- *(service)* A failed event log no longer fails a finished path operation
- Review findings on fileEdit, and the new tests split under 300 lines
- *(service)* A browser's upload link ends when its sessions are revoked
- *(service)* FileEdit's diff scans each line once, however many matches share it
- *(service)* The write path gives the temporary file its mode before the content
- *(service)* A repeated upload query field is refused, never a server error
- *(core)* FileUpload's query takes any replace or expectedSha256, as 3.17 did
- *(service)* Hash a file as a stream for its version checks
- *(service)* Find counts columns on line 1 after a byte order mark
- *(client)* A public page shows loading when its slug changes; MCP page tidying
- *(service)* Create a replacing temporary file private; re-review test gaps

### 🔨 Refactoring

- *(client)* One frame for every dialog that asks before acting (#356)
- *(client)* Shared tabs, copy button, status pill, error banner and loading line (#356)
- *(client)* The folder type filter is the search filters' dropdown (#356)
- *(service)* The server's own files use the write path; sweep them at startup
- *(service)* The export and diagram caches use the write path
- *(service)* Share link keys, link issuing and file-version checks
- *(service)* An upload link's terms carry a hash only for replace

### 📚 Documentation

- *(service)* The write path and its events in the 3.18 migration guide
- *(service)* Caches on the write path and event log failures in the 3.18 guide
- *(service)* Name the split temporary-sibling tests in the departures note
- Upload replace and upload links in the guides (#359)
- *(service)* FileUpload overwrites only with replace=1 and a precondition
- Find's paging keeps a lineCount window
- *(service)* The codes a repeated upload query field answers

### 🧪 Testing

- *(service)* Pin what upload links and the edit cap promise
- *(service)* Pin the upload-link key format and the repeated-field codes
- *(service)* Use a junction for the linked-folder replace test on Windows

### ⚙️ Chores

- Revise AGENTS.md for Version C and re-record the wire baseline

### 💼 Other

- Updated core
- Updated sdk
- Updated mcp

## [3.17.0] - 2026-12-04

### 🚀 Features

- *(oauth)* Default token lifetime, forced refresh, provider token fields kept (#275)
- *(status)* System status page for admins (#325)
- *(core)* Error codes for confirmation, media, size and partial failure
- *(config)* 3.17 config keys with defaults and ceilings
- *(config)* One locked config write that reloads and fails loudly
- *(events)* Schemas for the operation and key event kinds
- *(events)* One event log for webhook and server entries
- *(service)* Scope lists, the MCP fence and the mcpKey identity
- *(service)* Session cookies carry iat; sessionsValidFrom cut-offs
- RevokeSessions entry (self / all, confirmHost, sessionOnly)
- *(client)* Key submenu with Rotate share key and Revoke all sessions
- *(service)* Allow-list content sanitizer (DOMPurify on jsdom)
- Sanitize every rendered view; svg responses gain sanitized html
- *(service)* Sandbox raw active types and diagram SVG
- *(service)* PlantUML render policy and renderDiagram (T11)
- *(service)* Browse batches, sorts, filters and cursors (Decision 40)
- *(client)* Folder listings sort, filter, pin the header and scroll in batches (Decision 40)
- *(service)* Path lock manager with shared ancestor and exclusive tree locks
- *(service)* File writes, block edits and OAuth credential writes on the lock manager
- *(service)* File and folder operation routes
- *(client)* File and folder operations in the web UI
- *(service)* FileUpload route, refused before its body is read
- *(service)* FileImage, downloadLink and guide; fileContent binary=refuse, maxBytes and links
- Write only what you read (T16a, Decision 78)
- *(service)* Cap concurrent renderDiagram renders (T11a)
- *(service)* /mcp endpoint on jeeves 0.13 (T27)
- *(service)* Web UI pages refuse framing (T10f, Decision 79)
- MCP key routes mcpKey, mcpKeyCreate, mcpKeyRotate (T18, Decisions 33, 35)
- The MCP page (T18, T12a, T9a; Decisions 35, 81)
- One render pool for every diagram render (T27b, T27c)
- The plugin's key as consumer config (#339, Decisions 83, 85)
- Config redaction through jeeves' redact option
- The service CLI on jeeves' createServiceCli (Decision 86)
- *(sdk)* An MCP-key credential, and the listing values (T19, T12b)

### 🐛 Bug Fixes

- *(config)* Strip mermaidCliPath with a warning, like the other deprecated keys (#294)
- *(diagrams)* Export formats, embedded PlantUML includes, durable diagram registry, html blocks (#283, #287, #294, #324)
- *(events, build)* Event links signed by an admin's own key; no TS warnings in the build (#298)
- *(editing, events, watcher)* Block edits keep the file, conflicts are 409, event log appends, watcher key (#286, #294)
- *(events)* Event log creates its folder on the first event
- *(events)* Event links signed with a derived seed, never a share key
- *(diagrams)* No shell for jar renders; replacement patterns kept literal
- *(status)* One unresolvable service is down alone, not a 500
- *(markdown)* Path links skip code and existing links, hrefs encoded
- *(diagrams)* Embedded PlantUML always renders in its folder
- *(edits)* Lone CRs, checkbox guard, final break, quoted tables
- *(sharing)* Document links under a plain share keep its key (#299)
- Review nits for search, roots, the OAuth callback, build excludes
- *(oauth)* No nested tokens in extra; refresh=false accepted
- *(diagrams)* Registry hashes checked by engine; writes atomic
- *(status)* Page checks never overlap; no verdict before auth loads
- Gates green after the review fixes
- *(plantuml)* PDF-enabled jar; empty renders never served or cached (#328)
- *(sharing)* #299 links read the credential the access hook verified
- Admin rule takes a null key name; PlantUML test mock typed
- *(diagrams)* A failed registry write never throws, cleanup included
- *(auth)* No seed in the running config until it is saved
- *(config)* Config apply takes the config file lock
- *(service)* Scope checks follow the path a request resolves to
- *(service)* Resolved paths only add denials; every overlapping root
- *(service)* Navigation reads resolved denies as navigation; roots behind links
- *(service)* The fence spells protected paths with the request mapper
- Review round 1 for T9
- Review round 2 nits for T9
- *(service)* Sanitizer checks data- values, URL schemes and style sheets
- *(client)* No document markup in diagram or inline SVG views
- *(service)* Tokenize style sheets; data- values in a Map
- *(client)* Inline SVG images skip a URL that does not parse
- *(service)* CSS strings end at every CSS newline; url() whitespace unbounded
- *(service)* Drop data-cm from the sanitizer's kept attributes (T10g)
- *(service)* Restrict PlantUML for MCP keys only (owner decision)
- *(service)* PlantUML jar arguments, environment and renderDiagram limits
- *(service)* Embedded diagram hashes name their render policy
- *(service)* Hash-key race, PlantUML output settings, publicContent policy test
- *(service)* Count children without real-path lookups; bind cursors to their folder
- *(client)* A folder's view never inherits another's rows, depth or scroll; failed restarts
- *(service)* A link in a subfolder counts only if its target may be seen
- *(client)* Drop a folder's late answer; say when a list could not be loaded
- *(service)* FileWrite checks the file under its lock; route tests for a case variant
- *(service)* Review 1 of the file operations
- *(client)* Review 1 of the operation dialogs
- Follow-up review of the file operations
- *(service)* Count upload bytes as they arrive (review R2-R5, R8)
- *(service)* An aborted upload ends its body parse (follow-up F4)
- Review round 1 (R1-R8)
- Review round on d1487fc (F1-F8, F10)
- Review 5 nits (fallback tested by behaviour; tests use serverGuide; docs)
- Review 6 nits (fallback test sees the fallback used; guide-only wording)
- Review 1 (MCP_TOOL_PREFIX and MCP_SKILL in the contract; nits)
- *(service)* Cap concurrent renders for MCP calls only (T11a, next-mcp.md)
- Review 4 nits (cap wording; watcher stub sends the watcher's path form)
- Review 1 (key create retries on 409, rotate error in its dialog, Codex key out of the file)
- Review 2 nits (rotate error cleared on reopen; load and give-up tests)
- Review 3 nits (no cancel mid-rotation; publicContent description; test name)
- Review 1 (slice keys always redacted, reserved consumer ids, CLI texts named)
- Review 2 nits (throws docs, CLI texts with their 3.16.1 wording, blank key message, queued abort test)
- *(service)* Download links open exactly their file (#351)
- *(service)* Fence the config's lock and temporary files from MCP keys (#351)
- *(service)* Remove a <style> with element children and re-check every sheet (#351)
- *(service)* An MCP key's link origin is publicUrl only (#351)
- *(service)* File-operation edges: onto itself, same name, rename links, checks under the lock (#351)
- No body answers 428; CONIN$/CONOUT$ and trailing dots; names checked in the client (#351)
- *(service)* One leading slash accepted on every path input (#351)
- RenderDiagram's refused render, body limit and restricted jar environment (#351)
- *(service)* Sign-in returnTo refuses a backslash and control characters (#351)
- *(service)* FileWrite answers the browse path; departure keys unique across modules (#351)
- *(service)* Only the renderer's task-list checkboxes survive the sanitizer (#351)
- *(service)* An expiry must be digits only, so no key opens a path it wasn't signed for (#351)
- *(service)* Body paths take one leading slash too (#351)
- Only PlantUML's own refusal is a 400; review notes (#351)
- *(service)* Read PlantUML's refusal without the closing Error line (#351)
- *(service)* An empty segment after the root is collapsed, or 400 on the operations (#351)
- *(service)* A Java failure inside PlantUML's report is still a failed run; review notes (#351)
- Fix script
- *(service)* Recheck the caller's scopes under the operation lock

### 🔨 Refactoring

- Every touched source and test file under 300 lines
- *(diagrams)* One engine table; PLANTUML_EXTS for exports
- SOLID/DRY pass over the PR diff
- *(status)* One service probe for /status and systemStatus
- *(events)* Kind-typed appendEvent, OperationLogEntry from core; docs order
- *(service)* One admin rule; one JSON-body helper for the MCP access tests
- Finishing passes for T9
- *(service)* Finishing passes for T10
- *(service)* Drop an equivalent clause from the root guard
- *(service)* Case-only rename rule without implied clauses
- *(service)* One actorOf for operation and download-link events; coverage of a raw SVG's hash and a link that is no URL
- *(service)* HasTraversalSegment in util; the lock test counts its own file's locks (follow-up F1, F2)
- Client texts out of core; new @karmaniverous/jeeves-server-mcp
- MCP texts as jeeves 0.13 content recipes
- *(service)* One insider email match and one session re-check (#351)
- Shared key-seed, type-filter and config-type rules (#351)

### ⚡ Performance

- *(markdown)* No drive scan per render on Windows

### 📚 Documentation

- Plugin guide, deployment line, departure lists; test file re-encoded
- *(guides)* 3.17 config keys and the failing config write
- A held config lock is 409 for every config write; mcp.scopes in the refine table
- MCP keys, bearer precedence and the MCP fence; access decision flows
- Fence spellings, mcp.scopes candidates; diagram checks .. before 401
- Deny rules follow links; allow rules match the path as requested
- Mcp.scopes fences with deny; allow rules match the requested path
- Overlapping-root carve-out; fence listing wording
- *(service)* Fence comment names the UNC limit; test header matches
- Sessions, revokeSessions and the key menu
- Content-safety departures and the Decision 45 exception
- Content-safety value checks, style sheets and inline SVG images
- *(service)* Policy-bound diagram hashes, jar environment
- *(service)* What restricting MCP-key renders does not cover
- Folder listings in the guides; tighter listing tests
- What a cursor guarantees under size and modified sorts
- File locks in the 3.17 migration guide
- Locks are not re-entrant; short names key apart; what 3.16.1 locked
- Lock keys as pathKey defines them; drop a repeated wait in a test
- File and folder operations in the 3.17 guides
- *(service)* FileUpload in the guides and API reference
- *(service)* List a raw request body in the API reference (review R6)
- /mcp endpoint and the render cap (T27)
- Review 1 nits (/mcp methods, contract exports, README pointers)
- Review 2 nit (tool naming sentence in the migration guide)
- MCP endpoint headings without a code span (typedoc anchors)
- Regenerate the API reference (publicContent slug description)
- The T29 docs pass (T20)
- The revoke dialog and the MCP guide say download links survive until they expire (#351)
- SDK bearer credential, MCP guide limits and docs/TSDoc drift (#351)

### 🧪 Testing

- *(wire)* Re-record the wire baseline from 3.16.1 for 3.17.0
- *(wire)* Guide names departures in bold; departed replies pinned
- Cover the changed lines the coverage pass found open
- *(client)* Read the auth status through its hook in the provider test
- Table-driven config-write refusals; sorted imports
- Magic-link sign-in, config refinement rules, writer without insiders
- Type the magic-link refusal table
- Read kind in the appendEvent line test
- *(service)* Close mutation survivors in the access model
- *(service)* Search drops fenced hits for an MCP key's scope list
- *(service)* Sanitized diagram in the SDK round trip; trimmed use href
- *(service)* A style sheet with an unclosed comment is kept
- *(service)* Import the export handler once, outside any test
- *(service)* ParseMarkdown registers PlantUML restricted by default
- *(service)* Restore environment values the jar tests overrode
- *(service)* C4 standard-library renders need no Graphviz; refuse error images
- *(service)* Real-browser client tests in headless Chromium (T10b)
- Listing harness in its own module; cover the comparator, type menu and failed batches
- *(client)* Browser tests in the client's own Vitest; Chromium for every CI test job
- A scroll in the frame the user leaves is kept; one table for foreign cursors
- *(service)* Lock manager mutants; drop equivalent code in the keyed lock
- *(service)* File operation mutants; drop equivalent code
- *(service)* Keep the SDK round trip under 300 lines
- *(service)* Pin the upload hook order and a chunked upload
- *(service)* FileUpload checks its folder inside the file lock (T13a)
- *(service)* Upload lock test waits on the lock, not a timer (review R1, R7)
- *(service)* Upload refusals assert codes and 100 Continue; tests split (follow-up F1-F3, F5)
- *(service)* Reading entries: a text type with a NUL byte, links without an origin, watcher documents' links
- *(service)* The access matrix writes over the version it read (Decision 78)
- *(service)* Mutation gaps in the render cap and /mcp instructions
- *(service)* Search stays scoped through /mcp (next-mcp.md)
- Split the MCP page browser tests under 300 lines (review 4)
- One framing check per wire scenario (no single long test)
- Framing scenarios with it.for and one reset each (review 6)
- The runtime config carries diagrams.render.maxConcurrent (T27c)
- The real-jar arguments test runs its jar in a render slot (T27c)
- *(service)* Kill the four surviving sanitizer and render-pool mutants (#351)
- *(service)* Split the SDK round trip's insider entries into their own file (#351)
- *(service)* The traceability gaps T21 found (#351)
- *(service)* Import order and the Java command from plantumlJar (#351)
- *(service)* RenderDiagram's handler test keeps the real PlantUmlRefused (#351)
- *(service)* Bring coverage of the 16 files T21 listed back to base (#351)
- *(service)* Each in-lock real-path check refuses a link out of the roots (#351)
- *(service)* Keep coverage of every touched file at or above base (#351)
- *(service)* A refusal without its line number after ERROR is no report (#351)
- *(service)* Keep coverage of every touched file at or above base (#351)

### 🎨 Styling

- *(test)* Format the authStatus isAdmin cases (#298)
- Sort eventQueue imports

### 🔧 Build & CI

- *(service)* PlantUML 1.2026.10, the stock jar (it writes PDF)

### ⚙️ Chores

- A script that measures diagram render cost (T27c)

### 📦 Dependencies

- *(deps)* @karmaniverous/jeeves ^0.12.0, @modelcontextprotocol/server ^2.4.0, others to latest
- *(deps)* Update dependencies to their latest (peer-compatible) versions
- *(deps)* Sync the client lockfile with its manifest
- *(deps)* Rollup 4.69.2, globals 17.15.0, lucide 1.85.0 (owner decision 7)

### 💼 Other

- ﻿[3-17] fix(paths, links, config): Linux root mapping, share query on breadcrumbs, config validated as startup reads it (#293, #299, #294)

#293: on Linux every root keeps its id in URLs, the default `root` at `/`
too (rootUrlOf, the inverse of urlPathToFs), so breadcrumbs, search
browsePaths and resolve-path give URLs the routes resolve. Markdown path
links follow the roots (linkPathRoots): only existing paths under a root,
mapped the same way. The platform functions take the platform as an
optional parameter (as pathIndex does), so Linux mapping is tested on
every OS.

#299: one helper (browseRoute) builds in-app /browse routes; under a share
link they keep the page's auth query. Directory entries and now the
header's breadcrumbs use it.

#294 items:
- OAuth callback page titled with branding.name; every part escaped (the
  provider's error_description was echoed unescaped).
- Event schemas compiled once per loaded config (WeakMap), not per webhook.
- config validate and POST /config/apply validate the file as startup
  reads it: core prepareConfigFile + jeevesConfigFileSchema (deprecated
  keys stripped, ${VAR}s substituted); the raw file is still written.
- publicUrl comment says what uses it.
- Config template: dangling $schema dropped; publicUrl added so it
  validates (Google sign-in needs it); a test keeps it valid.

#298 (event links) is not in this commit: its design waits on the owner.

Wire departures: oauth callback error / unknown state / no params (title
from branding), named in guides/migrating-to-3.17.md.
- MCP guide and instructions as Markdown files (unverified)
- Updated core
- Centralized .env.local
- Updated mcp range
- Updated mcp
- Updated sdk
- Removed cross-env
- Restored color to build

## [3.16.1] - 2026-11-16

### 🐛 Bug Fixes

- *(openclaw)* Take server_export formats from link-info exportLinks
- *(openclaw)* Drop export formats the tool doesn't accept, anchor export URL derivation

### 💼 Other

- Updated sdk

## [3.16.0] - 2026-11-15

### 🚀 Features

- *(service)* Call jeeves-watcher through @karmaniverous/jeeves-watcher-sdk
- *(service)* DefineError errors for every SERVER_* code, registerErrorHandlers for JSON routes (T7, #315)
- *(service)* [**breaking**] Access hook enforcing each catalog entry's access class

/config and /config/apply need an identity with no scopes (an unscoped session or machine insider key); /status hides event commands and the Chrome path from other callers; share keys no longer authenticate insider routes (401), and an identity outside its scopes gets 403 SERVER_OUT_OF_SCOPE instead of 401.


- *(service)* One rotation route, fileWrite under the file lock, status redirect URIs, redacted configApply (#292, D11, D15, D17, D20)
- *(service)* Routes from the catalog (T9)
- *(sdk)* Add @karmaniverous/jeeves-server-sdk, a typed browser-safe client from SERVER_CATALOG (T10)
- *(service)* CLI status, config and config apply through the SDK, with --key (T11)
- *(client)* The web client on the SDK - one ServerClient (session or page share credential), errors shown by ServerError.code, downloads fetched as bytes and named by the client, link helpers, runner proxy entries (T12)
- *(openclaw)* [**breaking**] Build the plugin on the server SDK and catalog

server_rotate_key is removed (Decision 13), and
server_export returns { path, format, url } instead of fetching the
export.


- *(service)* One Markdown document loader for file API, export and link-info
- *(service)* Document titles - fileContent title, tab title {title} - {brand}, <title>/og:title in the gated /browse shell within a 1.5 s budget (T15, #262)
- *(service)* Raw downloads - ?download=1 attachments with RFC 6266 file names, credentials replaced and other query kept by deep-share rewriting, linkInfo downloadUrl; deep share stack helpers split out (T16, #316)
- *(service)* Export cache keyed by content, style, version and images (#288)
- *(export)* Named PDF print styles (printStyles, jeeves.print, X-Print-Style)
- *(service)* Google sign-in rejection page, auth.accessContact, SERVER_SIGN_IN_REJECTED, redirect-URI startup log, googleSignIn naming (T19, #304, #270)
- *(service)* Event queue reliability (#302, #285)
- *(runner,oauth)* [**breaking**] Runner proxy allow-list; oauthToken refuses scoped machine keys (D28)
- *(service)* Refuse scoped machine keys on the runner proxy and OAuth routes (D29)

### 🐛 Bug Fixes

- *(runner)* Proxy enable/disable with PATCH and surface toggle errors
- *(service)* Reject a backslash in the OAuth start origin
- *(service)* Percent-encode deep-share stacks in generated links and read a raw '+' back
- *(sdk)* Start the SDK at 0.1.0-0 with the server on ^0.1.0-0, so release:pre's lockfile refresh links it (T11a)
- *(openclaw)* Server_export rejects share for directory archives (insider-only)
- *(client)* Image and download links carry the page's share credential
- *(access)* Resolve catalog entries from the matched route; fail closed
- *(runner)* Refuse . and .. job IDs so the proxy stays on /jobs/<id>
- *(share)* Encode share URL path segments, refuse %2e%2e share targets
- *(service)* Encode insider share-for URLs, refuse control-char runner IDs and encoded dot share segments (T22 final review)

### 🔨 Refactoring

- *(service)* Remove the two production eslint-disable lines
- Remove the remaining production eslint-disable lines
- *(client)* Split SearchModal into focused components (search/), hooks (useFacets, useFacetFilters, useSearch, useOutsideClick) and pure helpers (searchFacets, resultChips), with tests; no behaviour change (T12a)
- *(client)* Split BlockHoverControls, Header, MarkdownView and FileBrowser under 300 lines
- *(service)* Drop configPersist's redundant re-assignment of insiders

### 📚 Documentation

- *(sharing)* Plain heading so the deep-shares anchor resolves in TypeDoc
- *(service)* Event queue delivery, cursor, rotation and timeouts
- *(service)* API reference generated from SERVER_CATALOG with a drift test; route notes replace the hand-written endpoint tables (#259)
- [**breaking**] Migrating to 3.16 guide, READMEs and the jeeves-server skill for 3.16.0 (#274)

jeeves-server 3.16.0 (with plugin 0.16.0, core 0.5.0 and SDK 0.1.0) changes the API in a minor version: Fastify's standard error body with SERVER_* codes and status changes, POST /rotate-key and GET /share removed, /config and /config/apply admin-only (unscoped insiders and keys), /status admin fields hidden, POST /event objects only, runner proxy pass-through, export cache reset, Node >=24.22.2, server_rotate_key removed and server_export returning URLs, serverEndpoints replaced by SERVER_CATALOG and the SDK. See packages/service/guides/migrating-to-3.16.md.



### 🧪 Testing

- *(service)* Record the wire baseline of every route from the branch base
- *(service)* Record path traversal with encoded separators in the wire baseline
- *(service)* Catalog response schemas reproduce every recorded wire-baseline success
- *(service)* Cover configPersist (case-insensitive match, untouched file, lock, read and write failures)
- *(service)* Split five test files over 300 lines by concern (pure moves)
- Cover gaps in touched modules (deep-share key, scope refs, search grouping, link-target normalisation, block hover toolbar)
- *(service)* Cache path index tests assume case folding only on Windows

### 🎨 Styling

- Prettier-format client sources; lint runs prettier --check and CI runs lint, typecheck and knip

### ⚙️ Chores

- Require Node >=24.22.2 in every package, CI and the CLI start-up check
- Remove the stale packages/service/vitest.config.js; package knip configs pass

### 📦 Dependencies

- *(deps)* Move to @karmaniverous/jeeves ^0.11.0 and bump every other dependency to latest

### 💼 Other

- Updated core
- Updated sdk

## [3.15.0] - 2026-10-14

### 🚀 Features

- *(auth)* Accept the URL key as k as well as key (#279)
- *(share)* Generate share and auth URLs with k (#279)
- *(service)* GET /health liveness endpoint (#259)
- *(core)* TrustProxyHeaders config setting; core 0.4.0
- *(share)* Report isDirectory from /api/share; server_share returns rawUrl for plain and deep file shares, none for directories

### 🐛 Bug Fixes

- *(share)* Share-for depth-0 links carry d (#282)
- *(share)* Authenticate author-written /api/raw/ links in deep shares (#269)
- *(export)* Render with the internal key and never cache a failed render (#295)
- *(export)* Render Mermaid file exports in a temp dir (#281)
- *(release)* GitHub release notes and changelog use the new version tag (#276)
- *(auth)* Build public URLs from publicUrl, not request headers
- *(share)* Bind deep share keys to one path; per-entry keys in listings
- *(auth)* Tighten auth on resolve-path, events and export-cache routes
- *(search)* Filter search results with the content-route scope matcher
- *(oauth)* Validate provider and account names before building credential paths
- *(release)* Match npm-package-template-ts#30 exactly (#276)
- *(config)* Require publicUrl when login flows are configured
- *(oauth)* Allow @ and + in credential provider and account names
- *(sharing)* Issue plain tree keys for share-for directory links without depth
- *(events)* Restrict /api/events to unscoped insiders
- *(release)* Pass the package-prefixed tag to git-cliff
- *(client)* Keep the share query on directory entry routes under a plain outsider share
- *(oauth)* Accept credential names that start with two dots
- *(oauth)* Reject start origins with credentials or a fragment

### 🔨 Refactoring

- *(sharing)* Build share URLs and deep share contexts through shared helpers
- *(routes)* Share insider, OAuth credential and public-origin guards; name event limits
- *(export)* Name the render-state attribute and values shared by pages and the renderer
- *(oauth)* Split the OAuth API routes into start, credential routes and a credential store

### 📚 Documentation

- K parameter, /status and /health, skill additions (#279, #259, #274)
- Deep share semantics, publicUrl and trustProxyHeaders, route auth
- Point event log readers to /api/events and fix an en dash
- Sync guides, skill, README and endpoint catalog with 3.15.0 behaviour
- Directory shares from the UI are plain; deep directory shares come from the API or plugin
- *(core)* Document ShareResponse.isDirectory; test /api/share isDirectory with and without a trailing slash

### 🧪 Testing

- *(docs)* Update the deep-share validation script for k and per-path deep keys
- *(events)* Pin the strict rule for insiders with any scopes configured
- Replace constant-only and weak assertions with behaviour checks

### 🎨 Styling

- *(client)* Prettier-format the 3.15.0 client lib files

### ⚙️ Chores

- *(release)* Tag-aware changelog and release notes (#276)
- Revert package version bumps (releases are done locally)
- *(release)* Check the declared core range before releasing server and plugin
- *(client)* Regenerate the client lockfile from its manifest

### 📦 Dependencies

- *(deps)* Update dependencies, adopt @karmaniverous/jeeves 0.7.0

### 💼 Other

- Updated core

## [3.14.1] - 2026-10-04

### 🐛 Bug Fixes

- *(service)* Enforce insider scopes for session-authenticated requests (#271)
- *(service)* Address review on insider scope enforcement (#271)

## [3.14.0] - 2026-09-29

### 🐛 Bug Fixes

- Adapt to puppeteer 25, archiver 8, markdown-it 15 and TypeScript 6 majors
- *(build)* Clear vite native-config, chunk-size and rollup outputToFilesystem warnings
- *(release)* Use --github.preRelease for release-it 21
- *(service)* Merge server_config_apply patches into the runtime config file (#265)
- [267] fix: tests and typecheck read core and CLI from source, not dist

Service and openclaw vitest configs alias @karmaniverous/jeeves-server-core
to packages/core/src, and their tsconfigs map it with paths, so typecheck
and tests pass on a clean checkout with no dist/. The rollup builds override
paths: {} and still build against the built core package. Service rootDir and
outDir move to tsconfig.build.json (TS 6 rejects source outside rootDir).

The config CLI test runs src/cli/index.ts through tsx instead of
dist/src/cli/index.js.

Source resolution exposes core's @deprecated mermaidCliPath, so the ignored
field is no longer copied into RuntimeConfig.

Closes #267
- Update root package-lock.json in release-it after:bump hook

### ⚙️ Chores

- Resolve knip findings and audit advisories (lodash-es override)
- Apply prettier across the repo; ignore generated CHANGELOGs
- Move every package to @karmaniverous/jeeves 0.6.0-4; allow install scripts by name

### 📦 Dependencies

- *(deps)* Ncu -u --peer across all packages
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-6
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-7
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-8
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-9

### 💼 Other

- Updated core
- Updated core
- Updated core
- Updated core
- Updated jeeves-core
- Updated core

## [3.13.1] - 2026-07-04

### 🐛 Bug Fixes

- SPA auth gate path prefix for share keys

## [3.13.0] - 2026-07-02

### 🚀 Features

- *(#252)* Self-validating signed token, delete magicLinkState
- *(#252)* OTP generation, AES-256-GCM encryption, email template
- *(#252)* Verification page, magicVerify route, sign-in redirect
- *(#253)* Server-side auth gate in SPA fallback handler

### 🐛 Bug Fixes

- *(#241)* Fix zero-byte ZIP export and add tar format for directories
- Address copilot review - returnTo type guard, archive error logging, aria-labels, outsider docs

### 🔨 Refactoring

- *(#253)* Remove client-side AuthGate, replace with AuthStatusProvider
- Extract shared page shell (DRY pass - signInPage, verifyPage, pageShell)

### 📚 Documentation

- Sync guides, skill, and API reference with #241 tar format, #252 OTP flow, #253 auth gate

### 🧪 Testing

- Add magicToken + pageShell tests, replace trivial export/verifyPage tests

### ⚙️ Chores

- Dependency audit - update minor/patch deps (prettier, eslint, rollup, tailwindcss)

## [3.12.2] - 2026-06-27

### 🐛 Bug Fixes

- Encode URL path segments in resolve-path API response

## [3.12.1] - 2026-06-27

### 🐛 Bug Fixes

- Resolve-path route must use /api/ prefix to match middleware bypass and meta caller

## [3.12.0] - 2026-06-25

### 🚀 Features

- Expose resolve-path API endpoint, add publicUrl to server config (#247)

### 🐛 Bug Fixes

- Prevent overlapping event queue batches, add eventQueue config (#245)
- Make resolve-path endpoint unauthenticated (#247)
- Remove publicUrl from plugin config, make eventQueueConcurrency configurable (#245, #247)
- Address Copilot review — drainLoop error handling, resolve-path 404/400, absolute path validation, stale cursor recovery (#245, #247)

### 🔨 Refactoring

- Extract resolveEventPaths helper, add skipAuth to ApiToolConfig (#245, #247)

### 📚 Documentation

- Update guides for eventQueue, eventQueueConcurrency, publicUrl, server_resolve_path (#244, #245, #246, #247)
- Sync skill, guides, and config reference with touched code (#244, #245, #246, #247)

### 🧪 Testing

- Replace trivial eventQueue tests, add resolve-path and config path resolution coverage (#244, #245, #247)

### 💼 Other

- Updated core

## [3.11.4] - 2026-06-19

### 🐛 Bug Fixes

- Include guides/ in package files (fixes /readme 404)

## [3.11.3] - 2026-06-19

### 🚀 Features

- Dynamic favicon from config

### 🐛 Bug Fixes

- Restore accidentally deleted types in types.ts
- Use correct versions for updated dependencies

### 💼 Other

- Lintfix

## [3.11.2] - 2026-06-16

### 🚀 Features

- Unified code block toolbar with word-wrap toggle and copy button

### 📚 Documentation

- Update README, user guide, and spec for unified code block toolbar

## [3.11.1] - 2026-06-15

### 🐛 Bug Fixes

- SPA sign-in, public content routes, magic link, URL encoding, dark mode
- Address Copilot review — XSS, open redirect, async I/O, React anti-patterns
- Resolve lint warnings — tsdoc escaping, restore eslint-disable, setState anti-pattern

### 🔨 Refactoring

- Replace all FastifyPluginAsync eslint-disables with FastifyPluginCallback

### 💼 Other

- Updated core

## [3.11.0] - 2026-06-14

### 🚀 Features

- Expand config schema for magic link auth and instance branding
- Surface branding in /status, redact emailAuth in /config
- Add branding context and wire into App and Header
- Add mailer service for magic link auth (nodemailer + handlebars)
- Magic link backend routes + token state + transport init
- Redesign sign-in page with email magic link form and branding support

### 🐛 Bug Fixes

- Address Copilot PR review comments on magic-link-branding
- Resolve lint errors (prettier, deprecated z.email, unnecessary optionals, async mocks)
- Only show auth buttons for fully configured modes (getEffectiveAuthModes)

### 🔨 Refactoring

- SOLID/DRY pass - generic TTL map, DEFAULT_BRANDING, setSessionCookie, renderErrorPage, export DEFAULT_TEMPLATE

### 📚 Documentation

- Update guides, README, and skill for magic link auth and branding
- Fix stale auth references in setup, SKILL, and api-integration guides

### 🧪 Testing

- Add ttlStateMap, errorPage tests; improve email tests with mock transport

### 💼 Other

- Updated core

## [3.10.15] - 2026-06-13

### 🚀 Features

- Add logging.level and logging.file config support (#213)
- Auth-gated SPA fallback with branded sign-in page (#214)

### 🐛 Bug Fixes

- Show edit button on rendered tab for insiders (#211)
- Address Copilot review and CI smoke test failures

### 🔨 Refactoring

- DRY deep-share param extraction, remove redundant nullish coalescing

### 📚 Documentation

- Sync README, guides, and core exports with touched code
- Sync SKILL.md and api-integration guide with touched code

### 🧪 Testing

- Add tests for extractDeepParams and sanitizeReturnTo, consolidate signInPage tests

### ⚙️ Chores

- Add zod direct dependency, remove stale package-directory

### 💼 Other

- Updated core

## [3.10.14] - 2026-06-11

### 💼 Other

- Updated deps

## [3.10.13] - 2026-05-30

### 🐛 Bug Fixes

- Add content/ to service package files field
- Background-cache service health checks in /status (#177)
- Scope refresh timer and add error handling per review

## [3.10.12] - 2026-05-29

### 🐛 Bug Fixes

- Thread auth key through Puppeteer export for raw image resolution (#220)
- Restrict auth key interception to local origin

### 🔨 Refactoring

- Use substituteEnvVars from @karmaniverous/jeeves core (#144)

### ⚙️ Chores

- Update dependencies via ncu --peer

### 💼 Other

- Updated core

## [3.10.11] - 2026-05-28

### 🐛 Bug Fixes

- Strip fragment from href before resolving deep share link target path
- Use strict undefined check for empty fragment preservation

## [3.10.10] - 2026-05-16

### 🐛 Bug Fixes

- Pin jeeves-server-core dependency to ^0.1.2

## [3.10.9] - 2026-05-13

### 🚀 Features

- Export config Zod schema via core package (#204)

### 🐛 Bug Fixes

- Resolve lint errors in export ordering and stale disable directive
- Remove unused zod dependency from service package

### ⚙️ Chores

- Bump @karmaniverous/jeeves to ^0.5.10
- Apply safe dependency updates
- Fix knip configuration hints
- Update all deps and migrate core/service to rollup+ts builds
- Merge main into branch, resolve package.json conflicts

## [3.10.8] - 2026-05-12

### 🐛 Bug Fixes

- Include scripts/ in service package files for postinstall

## [3.10.7] - 2026-05-12

### 🐛 Bug Fixes

- Edit-cell line offset — resolve td/th to table, not tr

### ⚙️ Chores

- Add npm publish safety net (.npmignore + gitignore *.local)
- Add files whitelists and npm-pack-check CI workflow
- Switch from auto-changelog to git-cliff

## [3.10.6] - 2026-05-03

### 💼 Other

- Updated jeeves-core

## [3.10.5] - 2026-04-26

### 🐛 Bug Fixes

- Mobile checkbox interaction — use removeAttribute + event delegation
- Resolve lint errors in MarkdownView scroll preservation
- Use scroll listener for scroll preservation per review

### 🔨 Refactoring

- Move enableCheckboxes to useLayoutEffect per review

## [3.10.4] - 2026-04-22

### 🚀 Features

- Create shared package, add missing plugin tools, DRY types (#194)

### 🐛 Bug Fixes

- Resolve pre-existing knip failures
- Upgrade client eslint to v10, fix lint errors from stricter rules

### 🔨 Refactoring

- Rename shared package to @karmaniverous/jeeves-server-core

### 📚 Documentation

- Sync all documentation with current implementation

## [3.10.3] - 2026-04-22

### 🚀 Features

- Add copy button to table cell hover controls (#188)

### 🐛 Bug Fixes

- Add /api prefix to OAuth API routes (#190)
- Guard navigator.clipboard before writeText calls
- Resolve state.json from state root instead of package directory (#185)
- Use path.dirname/basename for state dir resolution
- Remove state.json and dead keyRotatedAt code (#192)

### 💼 Other

- Updated jeeves core

## [3.10.2] - 2026-04-21

### 🐛 Bug Fixes

- Store insider seeds in config.json instead of state.json (#185)

## [3.10.1] - 2026-04-21

### 🐛 Bug Fixes

- Authenticate embedded images for all outsider shares (#183)

## [3.10.0] - 2026-04-21

### 🚀 Features

- /go/:slug shortlink redirects (#180)

### 🐛 Bug Fixes

- Resolve serverRoot via package.json discovery (#178)

## [3.9.0] - 2026-04-20

### 🚀 Features

- Markdown-it migration, block editing, OAuth2 flow (#162, #163)
- Cell edit popup textarea
- Block type label in edit popup
- Client-side undo/redo stack

### 🐛 Bug Fixes

- Resolve remaining React lint errors
- Resolve all pre-existing eslint errors
- Address Gemini review — undo correctness, reactivity, DRY, cleanup
- Preserve source mapping on diagrams and HTML blocks for block editing ([#167](https://github.com/karmaniverous/jeeves-server/pull/167))
- Constrain edit popup height to prevent overflow (#168)
- Address Gemini review — remove redundant variable, handle indented HTML blocks (#168)
- Resolve built client dir when running under tsx (#170)
- Address Gemini review — env vars, path-based detection, cross-platform docs (#170)
- Exclude dist/src from source-mode detection to fix CI smoke tests (#170)
- Add line wrapping and contained positioning to popup CodeEditor (#172)
- Unify cell/block editor, pure flex height chain, SOLID/DRY cleanup (#172)
- Ctrl+Enter save keybinding — use Prec.highest to override basicSetup (#175)
- Move undo/redo to header, preserve scroll on save (#174, #176)
- Move undo/redo to document toolbar next to width buttons (#174)

## [3.8.5] - 2026-04-15

### 💼 Other

- Updated jeeves-core

## [3.8.4] - 2026-04-14

### 🐛 Bug Fixes

- Prettier formatting in toggleCheckbox route
- Make clear-cache visible to outsiders in download menu
- Move DownloadDropdown outside isInsider gate in DirectoryRow

### 💼 Other

- Lintfix

## [3.8.3] - 2026-04-11

### 🐛 Bug Fixes

- Checkbox click handler — use native capture-phase delegation via ref callback, fix mtime stale-write flow

### 🔨 Refactoring

- Simplify checkbox toggle to fire-and-forget (no mtime, no conflict)

### 🎨 Styling

- Fix

## [3.8.2] - 2026-04-11

### 🐛 Bug Fixes

- Use descendant selector for checkbox indexing (li > input -> li input)

## [3.8.1] - 2026-04-11

### 🐛 Bug Fixes

- Checkbox toggle click handling for dangerouslySetInnerHTML

## [3.8.0] - 2026-04-11

### 🚀 Features

- Add checkbox indexing and mtime to markdown pipeline (#154)
- Add POST /api/file/*/toggle-checkbox endpoint (#154)
- Wire MarkdownView checkbox toggling (#154)

### 🐛 Bug Fixes

- Correct /events route path to /api/events (#156)
- Address Gemini review — URL boundary, checkbox regex, Cheerio, race condition
- Toggle-checkbox route wildcard position (CI fix)

### 🔨 Refactoring

- SOLID/DRY pass across v3.7.0 changes

### 📚 Documentation

- Sync documentation with v3.7.0 implementation

### 🧪 Testing

- Improve coverage and remove trivial tests

### 🎨 Styling

- Fix prettier formatting in markdown tests

### ⚙️ Chores

- Bump versions (service 3.7.0, openclaw 0.8.0)

## [3.6.5] - 2026-04-08

No changes to this package.

## [3.6.4] - 2026-04-05

### 💼 Other

- Unhoisted jeeves

## [3.6.3] - 2026-04-05

### 💼 Other

- Hoisted jeeves

## [3.6.2] - 2026-04-05

### 🐛 Bug Fixes

- Consume core importMetaUrl for plugin install (#150)

## [3.6.1] - 2026-04-05

### ⚙️ Chores

- Update @karmaniverous/jeeves to ^0.5.3 and bump minor/patch deps
- Update @types/node to ^25.5.2
- Update @karmaniverous/jsonmap ^0.3.1 → ^2.1.1

## [3.6.0] - 2026-04-03

### 🚀 Features

- Phase 1 — core service adoption (getServiceUrl, getBindAddress, Node 22 fast-fail)
- Phase 2 — core v0.5.1 wiring (cleanup escalation, getPackageVersion, substituteEnvVars TODO)
- Phase 3 — UX improvements (CSV tables, directory item counts, collapsible frontmatter, collapsible TOC)

### 🔨 Refactoring

- Address code review — async directory reads, CSV row normalization, extract mapDirectoryEntry
- Split TocSection.tsx — move utilities to tocUtils.ts (fixes react-refresh lint)

### 📚 Documentation

- Phase 4 — documentation updates for v3.6.0
- Fix Node version in deployment guide (20 → 22)

### 🧪 Testing

- Add missing test coverage for v3.6.0 features

### ⚙️ Chores

- Phase 5 — quality gates clean (knip fixes, remove package-directory dep)
- Remove TASK.md build artifact, DRY up Node version check and fix minor issues

## [3.5.2] - 2026-03-31

### ⚙️ Chores

- Bump core to v0.4.6 (init before run) + fix knip issues
- Bump core to v0.4.6 (init before run) + fix knip issues

## [3.5.1] - 2026-03-30

### 🚀 Features

- Integrate descriptor.run from core v0.4.5

## [3.5.0] - 2026-03-30

### 🚀 Features

- Replace cosmiconfig with direct JSON config loading
- Use getBindAddress from core, replace localhost with 127.0.0.1
- Define JeevesComponentDescriptor for server component
- Add GET /api/events endpoint for event log queries
- Add POST /config/apply endpoint using createConfigApplyHandler

### 🐛 Bug Fixes

- Use static bind default, bump openclaw core dep, remove local stub
- Decode HTML entities in TOC heading text (#102)
- Show user-friendly search error messages (#98)
- Encode browse path segments in API calls, add SPA catch-all (#50, #127)
- Resolve lint errors from core v0.4.4 migration
- Resolve startCommand path absolutely for CI compatibility
- Align config validate test assertion with core SDK output

### 🔨 Refactoring

- Replace hand-rolled package.json walk with packageDirectorySync (#96)
- Migrate GET /status to createStatusHandler factory
- Migrate openclaw plugin to core v0.4.4 SDK
- Replace hand-rolled CLI with createServiceCli(descriptor) (#106)
- SOLID/DRY cleanup

### 📚 Documentation

- Sync documentation with SDK adoption changes
- Add title front matter to all guides

### 🧪 Testing

- Add tests for diagramExport and sharing helpers

### ⚙️ Chores

- Bump @karmaniverous/jeeves to ^0.4.3, remove cosmiconfig dep
- Update deps (peer-safe)

## [3.4.2] - 2026-03-25

No changes to this package.

## [3.4.1] - 2026-03-23

### 🐛 Bug Fixes

- Runner proxy routes call /status instead of /stats and /health (#120)
- Runner proxy routes call /status instead of /stats and /health (#120)

## [3.4.0] - 2026-03-22

### 🚀 Features

- Bump core to v0.3.0 and consolidate status endpoint (#117)

## [3.3.1] - 2026-03-22

### 🚀 Features

- Add host bind and metaUrl config options

## [3.3.0] - 2026-03-21

### 🚀 Features

- Core v0.2.0 SDK adoption (#111) ([#111](https://github.com/karmaniverous/jeeves-server/pull/111))

## [3.2.1] - 2026-03-19

No changes to this package.

## [3.2.0] - 2026-03-18

### 🐛 Bug Fixes

- Add tagPrefix to auto-changelog config for monorepo tags

### 📚 Documentation

- Full documentation pass with PlantUML diagrams
- Fix diagram image paths in guides

## [3.1.3] - 2026-03-11

### 🚀 Features

- Explicit scope overrides take precedence over named scopes

## [3.1.2] - 2026-03-11

### 🐛 Bug Fixes

- Parse inline tokens in heading renderer (code spans, bold, italic)

## [3.1.1] - 2026-03-09

### 🐛 Bug Fixes

- Rendered tab persists when switching to Raw on watcher-rendered files
- Rendered tab persists when switching to Raw on watcher-rendered files
- Prevent full data reload on tab switch (only reload on path change)

### ◀️ Reverts

- Revert "fix: Rendered tab persists when switching to Raw on watcher-rendered files"

This reverts commit 572cec8bc999df7e834fa66ff948747f2d35be32.

## [3.1.0] - 2026-03-09

### 🚀 Features

- Extend /api/status with ?events=N for recent event log (#89)
- Render text/number facets as text inputs, chips for select/multiselect
- Schema-driven facet rendering by uiHint
- Two-step facet selection + garbage value filtering
- Garbage value diagnostics for inference rule debugging
- Metadata chips on search results with click-to-filter
- Search facets, metadata chips, and click-to-filter

### 🐛 Bug Fixes

- Cap schema-driven facet chips to fields with ≤30 values
- Use type=number input for number facets
- Increase facets timeout to 15s, add error logging
- Restore eager facet loading on modal open
- Text/number facets skip value cleaning, cast values to String
- Restore light mode text-foreground on Add Filter menu labels
- Make +N more chip overflow a clickable link that expands the result
- Close SearchableSelect dropdown on outside click (capture phase)

### 🔨 Refactoring

- Remove hardcoded filters, fix lazy facet loading

### ⚡ Performance

- Lazy-load facets only when 'Add filter' is clicked

### 📚 Documentation

- Document ?events=N query param on /api/status

## [3.0.1] - 2026-03-08

### 📚 Documentation

- Refresh README and guides for v3 CLI + config
- Add typedoc config and dependencies
- Add changelogs as children of package guide indexes
- Add guide index content and fix typedoc trailing comma

### 💼 Other

- Updated docs

## [3.0.0] - 2026-03-08

### 🚀 Features

- Migrate config from jiti/TS to cosmiconfig/JSON
- Add CLI commands (start, config validate/show, service)
- Add GET /api/status endpoint
- Internalize diagram dependencies (mermaid/plantuml)
- Add GET /api/link-info endpoint
- Add scroll anchoring for async diagram renders
- Add GET /api/search/facets proxy endpoint
- Schema-driven search facet filters (Step 10)
- Document rendering pipeline (Phase 4, Steps 16-18)
- Named access scopes (#84) ([#84](https://github.com/karmaniverous/jeeves-server/pull/84))

### 🐛 Bug Fixes

- Set rootDir and update start script path for monorepo layout
- Adjust rootDir depth for monorepo dist/src/config path
- Adjust relative paths for monorepo dist/src/ layout
- Cosmiconfig searchPlaces, SOLID/DRY pass, test coverage
- Resolve package.json path portably for version
- Remove unused parameter in linkInfo test
- Add missing return-await in facets handler
- Address Gemini code review feedback across PRs #65-#76
- Address all gap analysis findings
- Force white background in panzoom fullscreen (dark mode)
- Resolve all client ESLint errors and warnings
- Resolve knip unused files, dependencies, and exports
- CI failures and SvgViewer panzoom re-init bug
- CI rimraf resolution and remove redundant client steps
- Make resetConfig reload runtime config
- Plugin auth chain, status endpoint improvements (#83) ([#83](https://github.com/karmaniverous/jeeves-server/pull/83))
- Normalize path for watcher render (Windows backslash + uppercase drive)
- Resolve remaining lint errors (type annotations, unused params, unnecessary conditionals)

### 🔨 Refactoring

- Monorepo scaffolding (Phase 1, Step 1)
- Extract buildRuntimeConfig to resolve.ts (DRY)
- Extract shared renderMarkdownContent pipeline

### 🧪 Testing

- Add resolve.ts unit tests (21 tests)

### ⚙️ Chores

- SOLID/DRY/test coverage pass
- Migrate default port to 1934
- Add tsdoc.json to both package roots
- Add tsdoc.json to both package roots
- Make both packages releasable
- Add client as workspace member, align puppeteer versions
- Add knip configs, remove dead exports, clean all code quality checks

### 💼 Other

- Incorporate main (PR #77 gap-analysis)
- Publishconfig public access
- Lintfix
