# Changelog

All notable changes to this project will be documented in this file.

## [0.7.1] - 2027-01-01

### 🐛 Bug Fixes

- *(claude)* Sign in to AWS with jeeves-tools in the jeeves-admin start note
- *(claude)* Say how an IAM user's sign-in is handed over

### 🔨 Refactoring

- Remove unused exports and unchecked type assertions

### 📚 Documentation

- Don't name tests that are gone
- *(claude)* Correct when a cloud session adds a fleet, and name the renamed skill in the test files

### 🧪 Testing

- Keep only tests with a harm and a bug of their own
- Drop tests that catch nothing of their own, repair three
- Cover the bugs the review found uncaught
- Drop two rows that another test covers

## [0.7.0] - 2026-12-28

### 🚀 Features

- *(claude)* Make the hooks' Node 24 a cloud session's node too
- *(claude)* Add the contracts for asking, the pass and the conversation filter
- Transcript sharing in the catalog, the MCP tools and the plugin generator
- *(claude)* Ask before a transcript is saved, and save to one instance at most
- *(claude)* Send the conversation with a pass, to the chosen instance alone
- *(claude)* Tell nobody to set a key or variables for transcripts any more
- Save a project's main chat through the connector

### 🐛 Bug Fixes

- Keep a newer Node, and switch only to one that runs
- Keep who may read npm's settings, and test the Node each script needs
- *(claude)* Keep answers on a second pass, and leave out what editors add
- *(claude)* Leave out tool data beside a kept message, and every block an editor adds
- *(claude)* Leave out several added blocks in one text
- *(claude)* Bring no second question after an answer, and lose no notice
- *(claude)* Weigh each round of answers about a session together
- *(claude)* Ask every instance before a question comes up again
- *(claude)* Tidy what Claude is told about an open question
- *(claude)* Ask where sharing is on without a key, and test what was untested
- *(claude)* Keep an off, a deadline and the project's log where a hook is cut short
- *(claude)* Long messages get through in parts, and a no is never lost
- *(claude)* Take a yes that finds an earlier no still waiting
- *(claude)* Read the state again once a send is permitted
- *(claude)* Leave a session alone at an instance without server_sharing
- *(claude)* Take an earlier setup's key out only where nothing needs it
- *(claude)* Say whose key an environment holds, and which variable may stay
- *(claude)* Have everyone sign in before an environment's key goes
- *(client)* Answer the review of the Connect page
- *(client)* Answer the second review of the Connect page
- *(claude)* Send a turn's last reply with its own turn
- *(claude)* Tell the user when the sharing check is refused, and don't ask what this machine settled
- *(claude)* Wait for the last reply before anything of the send is decided
- *(claude)* Tell the repeated check from the repeated question, and claim no saving that isn't sure
- *(claude)* Wait for the reply also where the turn's end settles who gets the session
- *(claude)* Ask again once a cloud session's key no longer counts, and wait for a reply only where it can be sent
- *(claude)* Help whoever just chose to save where the network is closed, and say what to do in a project
- *(claude)* No help with the network after a no, and rules by the tool's real names
- Keep a main chat's turn whose send failed, and stop asking in vain
- Get past long messages in a project's main chat
- Keep a main chat's files below what Read cuts
- Have Claude send a project's main chat itself, and what the hooks can't
- Keep the fallback going, and what other sessions said
- Let the network a main chat is in decide who sends it
- Settle what happens while the network is tried or files are written

### 📚 Documentation

- *(claude)* Say that a cloud session's node becomes Node 24
- *(claude)* Describe every field of the file the plugins share
- *(claude)* Name the sign-in everywhere a key's removal is described
- Describe the dashboard Connect page, and drop the setup without the plugin
- *(claude)* Describe the refused check, the wait for the last reply and project environments
- *(claude)* A project's main chat can't be saved where its network is closed
- A project's main chat isn't saved, its threads are; offer a record there

### 🧪 Testing

- Check the mode of copied npm settings, and a start without any
- *(claude)* Pin how a row is judged by what is kept of it
- Count the new tool on the Connect page, and tidy its guides
- Drop tests that repeat a declaration, and compare the instance's address with the plugin's
- *(claude)* Stop repeating the hooks' wording in tests
- *(claude)* Compare each template with its file, and share the grounding
- *(claude)* Refresh the generated plugin's snapshot
- *(claude)* Split two long transcript test files
- *(claude)* The setup skill's snapshot
- Split the ticket tests, which had grown past 300 lines

### 🎨 Styling

- *(claude)* Sort two tests' imports

## [0.6.0] - 2026-12-27

### 🚀 Features

- *(claude)* Run the plugins' hooks on a Node of their own in cloud sessions

### 🐛 Bug Fixes

- *(service)* Let the plugin package alone say which services it supports
- Clear two lint errors and test that a package needs a version
- *(claude)* Never keep a Node that can't run, and recover fast from a stopped setup
- *(claude)* Clear only the unfinished downloads of the same Node version

### 🔨 Refactoring

- *(claude)* Tidy the own-Node code, and test that a hook's end is passed on

### 🧪 Testing

- *(claude)* Keep the launcher test's script on the checkout's drive

## [0.5.0] - 2026-12-26

### 🚀 Features

- Rename the MCP page to Connect, at /connect (#413)
- *(claude)* Contracts for the jeeves-admin plugin and claude.admin
- *(claude)* The jeeves-admin hooks
- *(claude)* GenerateAdmin() builds jeeves-admin and the jeeves-tools package
- *(claude)* Jeeves-cloud-setup and jeeves-status cover jeeves-admin
- *(claude)* Let a shell download raw files and exports from the instance
- *(claude)* Teach jeeves-corpus-gateway to download without a browser

### 🐛 Bug Fixes

- *(claude)* Pack only what npm publishes of jeeves-tools
- *(claude)* The start hook's findings keep the right copy of jeeves-tools
- *(claude)* The guard sees npm exec, -- and heredoc forms
- *(claude)* A launcher of jeeves-tools is asked for its version
- *(claude)* The guard follows commands inside other commands' arguments
- *(claude)* The guard reads what pwsh -Command - is fed, and launchers get 5 seconds
- *(claude)* Wait for a session lock that another hook is removing on Windows
- *(claude)* Check a session file again before a second try at removing it
- *(claude)* Let Claude fetch a signed jeeves-tools link
- *(claude)* Tell every session which jeeves-tools it has
- *(claude)* Never call jeeves-tools ready on too old a Node
- *(claude)* Say why no jeeves-tools is ready on a person's computer
- *(claude)* Have jeeves-cloud-setup always ask for the AWS sign-ins
- *(claude)* Ask which AWS accounts, SSO or IAM, and which permission set
- *(claude)* Tell cloud sessions how to sign in to AWS
- *(claude)* Check that the sign-in still waits before passing it the code
- *(claude)* Tell IAM profiles from role profiles in the sign-in note
- *(claude)* Have Claude carry on by itself after an AWS sign-in
- *(claude)* Say how an AWS sign-in ends, and what to do when it fails
- *(claude)* Let jeeves-cloud-setup add one fleet at a time
- *(claude)* Tell a cloud session which fleet each AWS profile is for
- *(claude)* Write fleet names as jeeves-tools takes them, and ask when unsure

### 🔨 Refactoring

- Fix what the shared lint rules find
- Split the plugin's contract fixtures by shape
- *(claude)* Read a command's program runs in one place
- *(claude)* The instance files' fixtures are a module of their own

### 📚 Documentation

- Comment every exported property
- Correct property comments that did not match the code
- Correct five more property comments
- *(claude)* Guide and README sections on jeeves-admin
- *(mcp)* Name export links in the tool table and the skill

### 🧪 Testing

- *(claude)* The golden files hold the cloud-setup block
- *(claude)* Close the gaps mutants found in the jeeves-admin tests
- *(claude)* The start hook goes on without the plugin's own version
- *(claude)* The cloud setup test needs no build
- Remove tests that repeat a declaration, a copy or another test
- *(claude)* Cover a failed install that takes the old copy away

### ⚙️ Chores

- Move onto @karmaniverous/repo-tools
- Upgrade repo-tools to 0.4.2

### 📦 Dependencies

- *(deps)* Move every package to @karmaniverous/jeeves 0.18.0

## [0.4.0] - 2026-12-21

### 🐛 Bug Fixes

- *(claude)* Leave the Node notice to Claude in cloud sessions
- *(claude)* Make the cloud Node note default to telling the user; require env
- *(claude)* The cloud Node note tells every other session to speak

### 📚 Documentation

- *(claude)* A project's main thread doesn't run on the Default environment

### 🧪 Testing

- *(claude)* Cover the Node check script's environment; docs: the cloud notice
- *(claude)* Re-record the generator golden for the new tree hashes

### 📦 Dependencies

- *(deps)* Update dependencies within peer constraints; jeeves 0.17.2, watcher-sdk 0.6.0, rollup 5

## [0.3.4] - 2026-12-17

### 🐛 Bug Fixes

- *(claude)* Launch plugin hooks without a shell and let them fail open

### 📚 Documentation

- *(claude)* Say Git Bash plays no part in launching the hooks

## [0.3.3] - 2026-12-16

### 🐛 Bug Fixes

- *(claude)* Count a send the deadline's timeout cut off as cut off
- *(claude)* A timeout that falls with the deadline is cut off too

### 📚 Documentation

- Highlight that a Claude plugin package release needs no server release
- Named operator procedures for updating the general skills and the Claude plugin
- Cloud setup script needs no edit on update; name the 3.20.0 cap
- Wording of the cloud container and 3.20.0 notes
- Give the CLI update command for an existing cloud container
- State a cloud environment's four settings as one checklist
- Name the shared secret's insider everywhere, and the skill's exception
- Say where a shared environment's transcripts are filed
- Match transcripts to insiders by Claude account email

## [0.3.2] - 2026-12-16

### 📚 Documentation

- *(claude)* Set up the Default cloud environment too
- *(claude)* Answer the review of the Default-environment setup
- *(claude)* Keep the npm prefix line for environments with their own Node link
- *(claude)* Name the npm prefix line and keep N set when merging it
- *(claude)* Step 4 keeps the chown and the 24.14.0 qualifier
- *(claude)* One rule for merging the Node block, in the skill and the script
- *(service)* Set every kind of Claude user up from the MCP page
- Highlight that new general skills ship with a jeeves update and a restart
- *(service)* Answer the independent review of the MCP page's Claude setup
- Answer the second review of the Claude setup
- Put the update rule before the skills-only exception; jeeves-status in chat

## [0.3.1] - 2026-12-16

### 📚 Documentation

- *(claude)* Give jeeves-cloud-setup's script the Node the hooks need
- *(claude)* Answer the review of the cloud-setup Node block
- *(claude)* Keep the npm prefix pin for scripts that link Node already
- *(claude)* Link /opt/node22/bin first in the cloud-setup Node block
- *(claude)* Clear the link-failure flag in the cloud-setup Node block

## [0.3.0] - 2026-12-15

### 🚀 Features

- *(claude)* Send transcripts from the hooks
- *(claude)* PR review hooks in jeeves-skills

### 🐛 Bug Fixes

- *(claude)* Keep a live session's state in catch-up
- *(claude)* Reset failure counts without touching a session's liveness
- *(claude)* Follow no redirect when sending a transcript chunk
- *(claude)* Keep transcript sends within their deadline, one failure a run
- *(claude)* Skip a log wholly past the deadline; cover the notice and docs
- *(claude)* Let catch-up go on past one session's content turned down
- *(claude)* Wait for a busy state lock no longer than the deadline
- *(claude)* Let catch-up go on only past a chunk too large
- *(claude)* Bound SessionEnd's own lock wait by its budget
- *(claude)* Read commands word by word and record pushes before they run
- *(claude)* Read heredocs, here-strings and substitutions in place
- *(claude)* Back the ready gate with a text check and read more shell forms
- *(claude)* Read pull request creates by their words alone, and wrappers by a table
- *(claude)* Leave out only the create's own text, and keep wrappers failing safe
- *(claude)* Leave out heredoc bodies fed to a create; scope env -S and the wrapper fallback
- *(claude)* Leave out heredoc bodies no shell runs beside a create
- *(claude)* Check only text that can act on GitHub beside a create
- *(claude)* Keep API names in the text check beside a create; leave out comments
- *(claude)* Leave git commands out of the API-name check beside a create
- *(claude)* Leave heredocs read by git out of the API-name check beside a create

### 🔨 Refactoring

- *(claude)* Share state-file naming and other-session updates; tighten transcript tests
- *(claude)* Share command matching, template filling and the atomic write
- *(claude)* One schema-checked state read for both hook stores

### 📚 Documentation

- *(claude)* Describe the transcript hooks; user guide transcripts and keys

### 🧪 Testing

- *(claude)* Drop an unused import from the notice test
- *(claude)* Fail a log read the same way on every platform
- *(claude)* Say why a folder never fails a log read on Windows

## [0.1.0] - 2026-12-15

### 🚀 Features

- *(claude)* Add the plugin package with the contracts and fixtures
- *(claude)* Skills, researcher and the plugins' static files
- *(claude)* Generate() builds the instance plugin and jeeves-skills
- *(claude)* Add the hook foundation
- *(claude)* Send hook requests through the proxy from code, on Node 24.14+
- *(claude)* Ground sessions, remind to search first, and guard tool calls

### 🐛 Bug Fixes

- *(claude)* Close the contract gaps the review found
- *(claude)* Pin the copied client's edges to Decision 181
- *(claude)* The review's findings on the generator
- *(claude)* Say which part of publicUrl is refused
- Answer the independent review of insider routes and server_record
- *(claude)* Break a stale hook lock by moving it aside, and release only your own
- *(claude)* Let the hooks run on any Node from 24.5.0
- *(claude)* Fail open at the process level, and retry a busy state rename
- *(claude)* One lock breaker at a time; clean up a failed lock write
- *(claude)* Pre-check before a break turn; test the purity scan
- *(claude)* Remove a lock whose handle fails to close; skip a turn on a gone lock
- *(claude)* Keep the first error when a lock cleanup fails
- *(claude)* Tighten the fetch and path guards after review
- *(claude)* Match quoted program paths in the command guards

### 🔨 Refactoring

- *(claude)* Share the hooks' JSON parsing and the continuing-session rule
- *(claude)* Make the hook settings schema-first, and read a plain option as a list
- *(claude)* Read the own-name context from state in one place

### 📚 Documentation

- *(claude)* Say a discarded lock file has no live holder
- *(claude)* Describe the hooks, sign-in and limits
- *(claude)* Say when the update notice and the reminder apply

### 🧪 Testing

- *(claude)* Pin the version to the files without the manifest's version
- *(claude)* Say why the skills named but not shipped stay out
- *(claude)* Keep the Node check's script free of dependencies; document the name rule
- *(claude)* Count side-effect imports and re-exports in the Node check's purity test
- *(claude)* Make the command-scan timing test catch overlapping runs
- *(claude)* State the linear-scan reason exactly; shorten the timing input
