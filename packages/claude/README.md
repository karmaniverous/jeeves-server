# @karmaniverous/jeeves-server-claude

The Claude plugin that a [jeeves-server](https://github.com/karmaniverous/jeeves-server) instance generates and serves. The instance writes in its own name, URL and description, then serves the result as `jeeves-<instance>` (its MCP entry, hooks and researcher). It also serves `jeeves-skills` (every skill), both as zips for claude.ai and as a hosted marketplace for Claude Code. From a jeeves-tools installed on the host, it can also generate `jeeves-admin`, for the people who run instances. Users never install this package directly: it is installed beside the server, which generates from it.

This release carries the **contracts**, the **generator**, the skills, the researcher and the **hooks**: grounding, guards and transcripts.

## Generator

`generate(inputs, server?)` (the package's main export) builds both plugins as byte-reproducible zips, with no I/O of its own (Claude plugin spec §4.2, §4.13):

```ts
import {
  generate,
  readPackageFiles,
  readTree,
} from '@karmaniverous/jeeves-server-claude';

const { plugin, skills, instance } = generate(
  {
    packageVersion, // this package's version
    packageFiles: await readPackageFiles(), // package.json, assets/, plugin/, skills/, built hooks
    generalSkills: await readTree(`${jeevesRoot}/skills/general`), // the host's @karmaniverous/jeeves
    publicUrl: 'https://jeeves.example.com',
    brandingName: 'Jeeves',
    description, // claude.description, or the server's generic line
    privacyPolicyUrl, // optional
  },
  { sharing: true }, // optional: what the server can do, here `server_sharing`
);
// plugin, skills: { name, version, zip, sha256 }; instance: the hooks' instance file
```

| Plugin | Name | Holds |
| --- | --- | --- |
| The instance's | `jeeves-` and the public host without a leading `jeeves` (`jeeves.example.com` gives `jeeves-example-com`) | `plugin.json` (display name, author, `network.hosts`, `userConfig`, privacy policy), `.mcp.json` (one HTTP server at `<publicUrl>/mcp`), the hooks (`hooks/hooks.json`, the bundled scripts and `hooks/instance.json`), `agents/researcher.md`, README and icon. No skills |
| `jeeves-skills` | `jeeves-skills` | This package's skills (`jeeves-corpus-gateway`, `jeeves-status`, `jeeves-record`, `jeeves-cloud-setup`) and every skill folder of the host's `skills/general/`, one grouping folder down written in at `skills/<skill>/`. Nothing that differs by instance |

> **A release of this package takes no jeeves-server release.** The server loads it from beside its own install (or `claude.pluginDir`) at start, once this package's `jeevesServer` range names the server (3.20.0 also refuses 0.2.0 and later): `npm install -g @karmaniverous/jeeves-server-claude@latest` (or an update in `claude.pluginDir`, where set) and a service restart serve both plugins at their new versions. A release out of range is refused, and the instance then serves no plugin at all: see the server's [Claude plugin guide](https://github.com/karmaniverous/jeeves-server/blob/main/packages/service/guides/claude-plugin.md#updating-the-claude-plugin) before you update.

> **Updating the general skills takes no release of this package.** They come from the host's global `@karmaniverous/jeeves` (or the server's `claude.jeevesDir`), read when the server starts: `npm install -g @karmaniverous/jeeves@latest` and a service restart serve a new `jeeves-skills`. See the server's [Claude plugin guide](https://github.com/karmaniverous/jeeves-server/blob/main/packages/service/guides/claude-plugin.md#updating-the-general-skills).

Each version is `<package version>+<first 8 hex of the sha256 of the plugin's files>` (the manifest's `version` left out), so any change in what an instance serves is a new version. `generate()` throws a `GenerateError` whose `code` says why it refused: `NO_PUBLIC_URL`, `DUPLICATE_SKILL`, `OVER_LIMITS` (claude.ai's 5,000 files or 200 MB), `MISSING_PACKAGE_FILE` or `INVALID_INPUTS`.

`readPackageFiles()` reads the hook scripts from the package's build (`dist/`), so a checkout must be built first (`npm run build`); it throws otherwise.

`npm run validate:plugin` builds the package, generates a sample of all three plugins and runs `claude plugin validate --strict` on each (with `--profile directory`, claude.ai's directory rules, except for `jeeves-admin`, which nobody lists there); CI runs it with the latest Claude Code.

### jeeves-admin

`generateAdmin(inputs)` builds the plugin that carries jeeves-tools, and jeeves-tools' npm package file on its own, from the jeeves-tools installed on the host. Like `generate()`, it does no I/O and gives the same bytes for the same input:

```ts
import {
  generateAdmin,
  readPackageFiles,
  readToolsFiles,
} from '@karmaniverous/jeeves-server-claude';

const { plugin, tools } = generateAdmin({
  packageFiles: await readPackageFiles(),
  toolsFiles: await readToolsFiles(toolsRoot), // the installed @karmaniverous/jeeves-tools
  publicUrl: 'https://jeeves.example.com',
  brandingName: 'Jeeves',
});
// plugin: { name, version, zip, sha256 }
// tools: { tgz, file, version, policyVersion? }
```

- **The plugin** is `jeeves-admin`, the same name from every instance. It holds jeeves-tools' skills, `tools/<file>` (the package file), the [hooks](#jeeves-admins-hooks) with `hooks/instance.json`, a README and an icon. It has no MCP server and no settings. Its version is jeeves-tools' version with a hash of the content.
- **The package file** is an npm package file like the one `npm pack` makes, written byte-reproducibly, so a server can offer the same file on its own.
- **`readToolsFiles(root)`** reads what npm publishes of jeeves-tools: `package.json`, the README and licence, and `dist/`. Nothing else in the folder is read, so a checkout's private files (`.env.local`, local settings) can't end up in the package file.
- **The supported range** is `jeevesTools` in this package's `package.json`, beside `jeevesServer`. A jeeves-tools outside it is refused with `TOOLS_OUT_OF_RANGE`, and files that aren't a jeeves-tools package with `INVALID_TOOLS` (`GenerateError.code`).

## Hooks

The instance's plugin runs its bundled scripts from `hooks/hooks.json` (Claude plugin spec §4.6), each self-contained (Zod bundled in), since a plugin's hooks run without `node_modules`. Every hook of every plugin starts through the launcher:

- `launch.mjs <script> [event]`, the same file in all three plugins, starts the script beside it in a Node that can run it ([below](#the-hooks-node)).

- `node-check.mjs`, at `SessionStart`: on a Node older than the hooks need (24.14.0, the first Node 24 with `http.setGlobalProxyFromEnv()`), it tells the user and Claude once, at the session's start, that the hooks are off. In a Claude Code cloud session (`CLAUDE_CODE_REMOTE` set) it speaks only when the hooks' own Node couldn't be set up, and tells Claude alone, with the reason, to tell the user.
- `jeeves.mjs <event>`, for `session-start`, `session-catch-up`, `subagent-start`, `user-prompt-submit`, `pre-tool-use`, `post-tool-use`, `stop`, `stop-sharing`, `pre-compact` and `session-end`. It calls `http.setGlobalProxyFromEnv()`, so that every request goes through `HTTPS_PROXY` when it is set, then reads the hook input, its settings by surface (in a cloud session, `CLAUDE_CODE_REMOTE` set, only the `JEEVES_*` variables; elsewhere the plugin option, else the variable), and the instance file beside it, and runs the event's hook. A hook fails open: with a Node too old, input or an instance file it can't read, a state file it doesn't know, or any error, it writes nothing.

Each hook starts `node` itself (exec form: `"command": "node"` with the launcher, the script and the event in `args`), so no shell runs on any platform, and sets `onFailure: "continue"`. A machine without Node then goes on working: the hook can't start, Claude Code notes that it failed, and the call, prompt or session goes ahead. Git Bash plays no part. In shell form, Claude Code on Windows without Git Bash ran the hook in PowerShell and counted a failed `PreToolUse` hook as a block, which on a machine with no Node refused every call the hook matches (Bash, PowerShell, search, fetch, subagents and every MCP tool). On Windows, `node` on `PATH` must be the real `node.exe`: a version manager that puts only a `node.cmd` shim there leaves the hooks unable to start, so they are off.

### The hooks' Node

A Claude Code cloud session starts on Node 22, and the hooks need 24.14.0 (`jeeves-admin`'s, 24.22.2, for jeeves-tools). In a claude.ai project's main thread there is no setup script that could change that. So in a cloud session whose `node` is too old, the hooks run in a Node of their own (server Decision 234), and make it the session's `node` too (server Decision 235):

- **Where:** `~/.cache/jeeves/node-v<version>/bin/node`, one for all the plugins. It is a link to the image's `/opt/node24` when that is at least the version the plugins would download; otherwise a download from nodejs.org, or else from npm's registry (`node-linux-x64`), made with `curl` and `tar`, which take the environment's proxy. Only the `node` binary is kept, and only when its SHA-256 is the one in `src/hooks/nodeSource.ts` and it runs on the machine.
- **When:** the hooks of a session's start set it up, whenever it isn't there (a resumed session can get a fresh container). They start at the same time: one does it under a lock that it keeps renewing, and the others wait; one that was stopped halfway holds the next up for 10 seconds at most. Every other hook only looks whether it is there, and otherwise does nothing.
- **For the session:** the same hooks of a session's start add a line to `CLAUDE_ENV_FILE` that puts that folder first on `PATH`. Claude Code runs it before each command, in subagents and resumed sessions too, and what a command starts (npm scripts, git hooks) inherits it. `npm`, `npx` and `corepack` come along from the image's Node 24; with a download, which brings none, the image's own run on the new Node. npm's global folder stays where it was, through an `etc/npmrc` beside the new Node, so that global commands installed before are still npm's to update. (With the image's Node 24, `npm install -g npm` therefore updates the copy in that folder, not the `npm` in use.) A command whose shell finds a Node that is new enough, from its profile for example, keeps that one; when it is the image's Node 24 that the hooks link to, its npm gets the same global folder as the rest of the session. Not reached: a login shell (`bash -l`), which sets `PATH` afresh, and what Claude Code starts itself (other plugins' hooks, local MCP servers). A repository that asks for an older Node gets this one all the same, until a command picks its own (`nvm use`, for one).
- **When it can't be had,** the scripts run in the session's `node`, as on any old Node: the hooks do nothing, and `node-check.mjs` and `admin.mjs` say why.
- **On a person's computer** nothing is downloaded or set up: an old Node is reported, as before.

To move to another Node, change `OWN_NODE_VERSION` and `sha256` in `src/hooks/nodeSource.ts`: the checksum is that of `bin/node` in the linux-x64 archive (checked against the release's `SHASUMS256.txt`), the same file as in the npm package.

What each event does (§4.6):

- `SessionStart`: the grounding (the instance's name, its corpus description and the thread id for `jeeves-record`) and what [saving the conversation](#asking-before-a-transcript-is-saved) needs, redone on `compact` and `resume`; at the session's start only, a `GET /status` (2 seconds at most) that adds a line when the server is outside the supported range and an update notice when the instance serves a different version of the plugin.
- `SubagentStart`: the corpus note, so a subagent knows the corpus too.
- `UserPromptSubmit`: each link to the instance in the prompt becomes its browse path and the tool that reads it; a question about saving the conversation that is still open comes up once more, and a saved session with nothing left to send with has Claude check again. In a claude.ai project the prompt goes into the [plugin's own log](#transcripts).
- `PreToolUse`: the researcher may use only the instance's read tools; a fetch of the instance's pages (WebFetch, or curl, wget or their PowerShell forms) is denied in favour of its tools, except a signed download or upload link and, in a shell, a download (which an MCP key opens); a delete, move or rename asks the user (a dry run goes through); and a filesystem or web search gets a search-first reminder, at most three times for each kind, until a search of the corpus follows a reminder of that kind. The instance's own `server_sharing` is allowed without a prompt.
- `PostToolUse`: notes that the corpus was searched, and in a cloud session learns its own tool names; reads what `server_sharing` answered, and trades its ticket for the session's pass; notes what `server_transcript` took. In a claude.ai project, what Claude posts, edits, asks on a card or starts a thread with goes into the plugin's own log.
- `Stop` (`stop-sharing`, in the foreground): keeps Claude from ending its turn, once each for checks it hasn't made, a question it hasn't put, the same when it came up again, and a notice it couldn't give yet; and, where [Claude sends the conversation itself](#claude-sends-it-itself), once a turn to do that.
- `Stop` and `PreCompact` (async): send the conversation in the session's log. While sharing is off, they only ask whether it still is.
- `SessionEnd` (in the foreground): records that the session ended and sends the rest of the log within its budget (`CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS`, 1.5 seconds by default, less a margin), its last chunk marked `final`.
- `SessionStart`, a second, async hook (`session-catch-up`): sends what earlier sessions left unsent (an ended session at once, another once its state has gone an hour unchanged, `updatedAt`), deletes the state of a session whose logs Claude Code has deleted (one that names no log only once it ended or after 30 days), and removes files an interrupted hook left (temporary writes, moved-aside and old locks) once they are an hour old. The plugin's own logs, and what waits for Claude to send (`<session_id>.outbox/`), go 30 days after their last change, the files the plugins share after 90.

### Asking before a transcript is saved

Where the server has `server_sharing` (`sharing` in `hooks/instance.json`), the hooks see to it that the person is asked, and that a session's transcript goes to one instance at most (server spec 3.23, Designs 14 and 16).

1. **The check.** At a session's start, each plugin puts its instance into a file they share, `~/.claude/jeeves/sessions/<session_id>.json`, and has Claude call that instance's `server_sharing` (which sends nothing of what is said, and which auto mode can refuse: Claude then tells the user) with the session's id and its project: the claude.ai project's id, else the repository's `origin` address without what differs between clones, else the folder (in a cloud session without a repository, none).
2. **The outcome.** `PostToolUse` takes an answer for its own by its `publicUrl`, and only one about this session. Once every instance has answered, the nearest setting decides: the session's, the parent session's, the project's, then the person's. The last answer to a round of checks gives Claude what follows (one that passes on the person's choice, or goes to a subagent, doesn't):
   - one instance is on by default and the rest are off: a notice, once;
   - one or more are to ask, or two are on: the question, with one choice for each and "not this one", the one that is on first;
   - all are off, or the operators don't let the person send: a notice, once.
3. **The answer.** Claude passes it to every instance with `set`. The shared file's `chosen` then names the plugin whose instance gets the transcript, or nobody.

Claude is held at the end of a turn once if it hasn't made the check, once if it hasn't put the question, once more where that came up again and a failed check kept it back, and once for a notice still to give. An instance that then still hasn't answered is left out; on a person's own computer Claude says how to connect it, once a week at most. A notice that waited for such an instance comes at that end too. Where Claude made no check at all, it is told once more at the person's next message. An unanswered question comes up once more at that message too, after a check whether it was answered elsewhere; in a claude.ai project, whose threads share the answer, Claude goes on asking all the instances at each message. A resumed session checks again as well. Where `CLAUDE_CODE_SESSION_ATTENDED` is `0` (`claude -p`), nobody is asked and nothing is held: without a setting, nothing is saved. The check then says `unattended`, so that a notice stays due for a session somebody watches. A session that a schedule or another session started isn't asked until the person writes in it.

A session that Claude starts from this one finds the same answer through a line in its first message, `Jeeves parent session: <id>`. Claude is told to write it, and a call of `start_thread` or `create_trigger` without it is held back once where the child couldn't find the answer by itself.

On this machine, `share_transcripts` set to off, or a `transcript_projects` that doesn't list the folder, means that nothing is asked; on since the session began, with the folder listed and something to send with (`mcp_key`; in a cloud session the environment's, until the session has had a pass), counts as "always" where the person hasn't chosen. The instance itself then still answers `ask`, so a note after the check tells Claude that this machine has settled it and there is nothing to ask.

### Transcripts

**What may be sent** (server spec 3.23, Design 16) is asked before every batch:

| The instance's server | A session is sent |
| --- | --- |
| has `server_sharing` | while the shared file's `chosen` names this plugin, and `share_transcripts` isn't off, nor the folder left out of `transcript_projects`. Without a shared file it can read, nothing is |
| doesn't | while sharing is on, with the folder listed, now and when its state file was created |

**With what:**

- On a person's own computer with `share_transcripts` on, the MCP key, in `X-Jeeves-Event-Key`.
- In a cloud session with `JEEVES_SHARE_TRANSCRIPTS` on that never had a pass, the key the environment's proxy adds. The hook sends none itself, names the participant from `CLAUDE_CODE_USER_EMAIL` and says `keyVia: "networkSecret"`.
- Else the session's **pass**, in `X-Jeeves-Transcript-Pass`. Every `on` of `server_sharing` brings a ticket, good for ten minutes and one trade; the hooks trade it at `POST /api/transcript-pass` once this instance is the one chosen: after the answer, at the turn's end, or at the person's next message. The answer to a send can bring a newer pass. One that ran out or was refused isn't a failure: Claude checks again at the person's next message, once an hour at most, and gets a new ticket. The pass stays in the session's state file, which only its user can read, and in no log, error or text Claude sees.

**What is sent** is the conversation alone: `conversationOf` picks it before anything leaves the machine. Tool calls and their results, reasoning, and subagents' logs stay there. A row in no known form goes as it is; a line that is no row, such as a piece of one, stays. Where several instances are asked about, the question itself is left out too, since it names the others. What is left out keeps its place in the offsets, and counts as acknowledged with what follows it.

**Off, and on again.** At `off` or `denied`, whether Claude passed it on or the answer to a send says so, the session pauses, and so it does while another instance has it. After each turn the hooks then send an empty chunk to hear whether it is on again (only with a pass, and not while another has it). What was said meanwhile is never sent: the log goes on from its end. A session that begins as a copy of another (`/branch`, `--fork-session`) sends only what is new: the rest is the first one's to send, or not to.

**claude.ai projects** keep no log on disk, so the plugin writes one, `<session_id>.project.jsonl` beside the session's state, whatever path Claude Code names: a row for each prompt, and for what Claude says through the project's tools. It is sent like any other. "Not this session" deletes it.

<a id="claude-sends-it-itself"></a>

**Claude sends it itself** (server spec 3.23, Design 19), by calling `server_transcript`, in two cases only, and only once the person said yes to this instance:

- **In a claude.ai project's main chat while its network refuses the instance.** Such a chat, told by its messages' envelope, starts in an environment of Claude's own, whose network nobody can change, and can come into another one later. Nothing names the one it is in, so each hook that would send tries the instance's `/health` first, with nothing in the request. Where the proxy refuses (403), no ticket is traded, nothing is posted, no failure is counted and nothing is said of the network. Where it lets the hooks through, they send, as anywhere else; both ways move the same offset, so what one sent the other leaves out.
- **Anywhere once the hooks failed:** at once where a cloud environment's proxy refuses the instance (403) as a ticket is traded, else after two trades or sends in a row that failed. The hooks go on trying each turn, and Claude stops as soon as one gets through. Except in a project's main chat, Claude also tells the person, once a session, that they should check whether the network allows the instance's host, and how.

1. At the end of a turn that added something, `stop-sharing` writes it into files in `<session_id>.outbox/` beside the session's state, readable by their user alone, in place of the last turn's. Each holds one call's arguments: who said what, and when. Claude has to write every word out again, so there are two files at most, each small enough for `Read` to give whole, and of a message over 20,000 bytes the rest is left out, with a note that it was. What doesn't fit goes at the next turn's end.
2. Claude opens each file and calls `server_transcript` with what it holds. No hook calls it: a connector hook's call of a tool that stores something doesn't arrive.
3. `PostToolUse` notes the instance's `stored: true`, and the log's offset moves as far as every file before arrived too. Nothing compares what arrived with the log. A message keeps its id, so one that both Claude and a hook sent is filed once.
4. When a call is refused or fails, Claude doesn't repeat it in that turn, and tells the person why and what to change (the tool's permission on the connector, most often). The next turn tries again. When it got no further in the log two turns in a row, Claude says that the conversation is no longer saved, and isn't asked again until the person asks to save it once more, or the hooks get through.

**The sending itself** (§4.7, §4.13). A send reads the log's complete lines past the acknowledged offset, without holding the lock, and posts them to `<publicUrl>/event` as `jeeves.claude.transcript` chunks under 900 KiB; a line too long for one chunk goes in parts, each carrying the line's own offsets, and one that a send didn't finish goes on with the next part. The offset moves only when `/event` answers `matched: "claude-transcript"` for every chunk of a run or line, and never back. Any other answer (a redirect included: the hook follows none, so the key goes nowhere else), or, with a server that has no `server_sharing`, sharing locally without `mcp_key`, counts a failure, and the rest waits for the next send. A ticket that can't be traded, or that the instance refuses, counts as a failure too, where the session has no key or good pass to send with. `Stop` waits up to 3 seconds for the log to hold the turn's last reply (`last_assistant_message`), which Claude Code can still be writing. `Stop` and `PreCompact` stop after 20 seconds, within their timeout, and the rest goes next time. A hook run counts one failure at most: `SessionEnd` stops sending at the first, and so does catch-up, except when only that session's chunk is too large (413, from a proxy in front of the instance), when it goes on to the other sessions. Under a deadline, a hook waits for a busy state lock before sending no longer than the deadline allows, no chunk starts late, none waits past it, and a send it cuts off isn't a failure. When a state file changed in the last 7 days has 3 failures since the last notice, the next `SessionStart` asks Claude to tell the user once, with the likely cause.

**The state.** Each session's state is one file, `~/.claude/jeeves/<plugin>/<session_id>.json` (under `CLAUDE_CONFIG_DIR` when that is set), checked against `stateFileSchema` and changed only under `<session_id>.lock`: created exclusively, waited for up to a second, removed as stale after 30 seconds, and written by renaming a temporary file over the old one. The first hook of a session creates the file, recording the working directory and whether this machine's settings allow a key; at `SessionStart`, the first copy of the plugin claims the session, and on `compact` or `resume` only the grounding is redone.

MCP tools are matched by the end of their name (`__server_search$`), whatever the prefix, and a hook acts only on its own instance's tools (`mcp__plugin_<plugin>_<plugin>__` locally, `mcp__<plugin>__` from the connector); in a cloud session that hasn't yet seen its own name, on any Jeeves tool.

**`jeeves-skills`' PR review hooks** (Decisions 72, 73). `jeeves-skills` carries its own `hooks/hooks.json` and `review.mjs <event>` (from `src/review/`, built into `dist/skills-hooks/`), the same for every instance and making no network call. Its hooks are launched as the instance's are: exec form, `onFailure: "continue"`. They hold a pull request only when they ran and found a push since the last run of the skill; a hook that can't start or crashes never refuses a call. `JEEVES_PR_REVIEW_SKILL` names the skill (default `jeeves-pull-requests`, matched by name or the part after its last `:`); empty turns them off.

- `PostToolUse` (`Bash`, `PowerShell`, `Skill`, `__create_pull_request`): a run of the skill is recorded; a call that opened a pull request (`gh pr create`, a REST create through `gh api` or `curl`, `__create_pull_request`) adds a reminder naming the pull request from the result, once per pull request, and for one opened ready (any create not positively a draft), to turn it back into a draft first.
- `UserPromptExpansion`: a typed `/<skill>` is recorded as a run.
- `PreToolUse` (`Bash`, `PowerShell`, and GitHub MCP tools by name ending): a push (`git push`, `__push_files`, `__create_or_update_file`, `__delete_file`) is recorded before it runs, in order with the runs. Marking a pull request ready (`gh pr ready`, `…/ready_for_review`, `markPullRequestReadyForReview`, an MCP update to `draft: false`) is denied unless a run came after the session's last push, and always when the same command also pushes. Opening a pull request is never denied.
- Commands are read word by word, as the shell would split them, so text in quotes, heredoc bodies (their `$(…)` included), PowerShell `@'…'@` here-strings and comments (a PR body, a commit message) doesn't count as a command, while commands in `$(…)`, backticks, `bash -c`, `pwsh -Command`, `cmd /c`, `eval` and `Invoke-Expression`, inside PowerShell `{ … }` blocks, and after wrappers such as `env` (and `env -S`), `sudo`, `timeout` and `xargs`, do; when a wrapper's options can't be told apart, the first `git` or `gh` after it counts. No reader follows every shell form, so a command whose text names `pr ready`, `ready_for_review` or `markPullRequestReadyForReview` anywhere counts as marking ready (a search or a comment that mentions them included). When a command also opens a pull request, the create's own text, the heredoc bodies fed to it and `#` comments are left out; `ready_for_review` and `markPullRequestReadyForReview` count anywhere else but in `git` commands and the heredocs they read (a commit message), while `pr ready` counts only where it could act on GitHub (a command naming `gh`, `curl`, a shell or an evaluator other than the create, what pipes into one, the heredoc bodies they read, and text outside every command). So a PR body may say `gh pr ready` in the create, a heredoc, a here-string, a variable or a file written first, while `gh pr ready`, an API call or a GraphQL query in a variable beside it still counts. A command nested too deep to read counts as pushing and marking ready. A push the reader can't see (a program named through a variable, a script fed to a shell on its input, a substitution in an unquoted heredoc) isn't recorded.
- `SessionStart`: removes state files untouched for 30 days.

Their state is one file per session in `~/.claude/jeeves/jeeves-skills/`, under the same lock and atomic write as the instance plugin's.

### jeeves-admin's hooks

`jeeves-admin` carries its own `hooks/hooks.json` and `admin.mjs <event>` (from `src/admin/`, built into `dist/admin-hooks/`), launched as the others are: exec form, `onFailure: "continue"`. A hook that can't read its input or its instance file writes nothing.

- `SessionStart` (240 seconds) looks for the `jeeves-tools` commands on `PATH`, one for each installed package; one that is only a launcher (pnpm's, a version manager's) is asked for its version, except on Windows. In a Claude Code cloud session (`CLAUDE_CODE_REMOTE` set) it runs `npm install -g` on the plugin's own package file unless the first copy found is that version, and tells Claude how it went: installed, failed (with npm's last lines), or installed but behind another copy on `PATH`. jeeves-tools needs Node 24.22.2: where the session's `node` is older, the hook changes the first line of the installed command so that it runs on [the hooks' own Node](#the-hooks-node); without one, it installs nothing and says so. Elsewhere it installs nothing: it says when the command is missing, another version or there more than once, with the command that fixes it. Where the right version is there, it says so, so that Claude can always answer which one it has. After a compaction it says only that, and does nothing else. Otherwise it asks the instance's `/status` for `claude.admin` and says when the version served is another one, and when its `policyVersion` is higher.
- `PreToolUse` (`Bash`, `PowerShell`) answers `ask` for a command that runs jeeves-tools' `destroy`, `restore`, `move`, `fleet init` or `fleet retire`, naming it, a dry run included; `--help` goes through. In bypass-permissions mode it stays silent. It reads commands as the review hooks do, so it sees one behind `npx` and the like, `exec` (`npm exec`, `nvm exec 24`), a wrapper, a nested shell or a heredoc that a shell runs, or after a `--` (`aws-vault exec ops -- jeeves-tools …`). It doesn't see one inside a script file, piped into a shell, run from a checkout through `npm run`, or behind a launcher it doesn't know.

The [user guide](guides/user-guide.md) covers installing, updating and removing the plugins.

## Contracts

`@karmaniverous/jeeves-server-claude/contracts` holds the Zod schemas (imported from `zod` alone) for every shape that two components must agree on (Claude plugin spec §4.13). A reader refuses a `v` it doesn't know.

| Schema | Shape | Written by | Read by |
| --- | --- | --- | --- |
| `instanceFileSchema` | `hooks/instance.json`: the plugin's name, URL, host, display name, server range and corpus description, and `sharing` when the server has `server_sharing` | the generator | the hooks |
| `adminInstanceFileSchema` | `jeeves-admin`'s `hooks/instance.json`: the instance's URL, host and display name, and the jeeves-tools version, file and policy version | the generator | the `jeeves-admin` hooks |
| `claudeStatusSchema` | the `claude` object of `/status` and `server_status`, with `admin` (the `jeeves-admin` version and its jeeves-tools) only where the instance offers it | jeeves-server | the hooks, `jeeves-status` |
| `marketplaceSchema` | the instance's `marketplace.json`: two `archive` entries, no `version` | jeeves-server | Claude Code |
| `stateFileSchema` | the per-session state file | the hooks | the hooks |
| `sessionSharingSchema` | the file the instances' plugins share about a session: what each instance answered, and the one that gets the transcript. A field it doesn't know stays | the hooks of every instance's plugin | the same |
| `transcriptChunkSchema` | a `jeeves.claude.transcript` chunk posted to `/event` (under 900 KiB) | the transcript hooks | jeeves-server |
| `transcriptBatchSchema` | what a file holds that Claude sends with `server_transcript` | the transcript hooks | Claude, jeeves-server |
| `conversationOf` | what of a log row is conversation: a function, for whoever sends or files one | — | the transcript hooks, the drain |
| `eventAnswerSchema`, `isTranscriptAck` | `/event`'s `{ matched, sharing?, pass? }`: only `claude-transcript` acknowledges a chunk; the other two come only for a chunk sent with a pass | jeeves-server | the transcript hooks |
| `sharingInputSchema`, `sharingAnswerSchema`, `SHARING_TOOL` | `server_sharing`'s input (a check, or a setting for the session, the project or the person) and its answer, with a ticket when the session is kept | Claude, jeeves-server | jeeves-server, the hooks |
| `passRequestSchema`, `passSchema`, `PASS_PATH`, `PASS_HEADER` | the trade of a ticket for a pass, which files one session's transcript, and the header the pass travels in | the hooks, jeeves-server | jeeves-server, the hooks |
| `recordInputSchema`, `recordEventSchema`, `recordAnswerSchema` | `server_record`'s input, the `jeeves.claude.record` event, its answer | `jeeves-record`, jeeves-server | jeeves-server, the drain |
| `identitySchema` | the server's `identity`: `{ insider, via, client?, participant? }`, where `client` is any `{ name, version }` the body sent (`copiedClientSchema`) | jeeves-server | the drain |
| `stdinEventSchema` | an insider-route event as a drain command reads it on stdin: the chunk or record, with the server's `identity` and `receivedAt` | jeeves-server | the drain |
| `filedEnvelopeSchema` | a filed file, `{ v, metadata, message }` | the drain | jeeves-watcher's rule, readers |
| `READ_TOOLS` | the server's read tools by bare name (`server_search`, …), the only MCP tools the `researcher` may call | jeeves-server's catalog (its tests check the list) | the hooks |

Each schema's type is exported beside it (`InstanceFile`, `TranscriptChunk`, …). The building blocks are exported too: `pluginNameSchema` (`jeeves-<name>`), `instancePluginNameSchema` (any of those but `SKILLS_PLUGIN`, `jeeves-skills`, and `ADMIN_PLUGIN`, `jeeves-admin`), `clientSchema` (what a sender claims), `keyViaSchema` (what a hook sent with), `sharingInstanceSchema` (one instance in the shared file), `sharingStateSchema` and `isoMillisSchema`.

## Fixtures

`@karmaniverous/jeeves-server-claude/contracts/fixtures` exports, for each shape, `valid` examples its schema accepts and `invalid` ones it refuses: `instanceFile`, `adminInstanceFile`, `claudeStatus`, `marketplace`, `stateFile`, `sessionSharing`, `transcriptChunk`, `eventAnswer`, `sharingInput`, `sharingAnswer`, `passRequest`, `passAnswer`, `recordInput`, `recordEvent`, `recordAnswer`, `stdinEvent` and `filedEnvelope`. It also exports the shared `values` (one instance, insider, session and record). The plugin, jeeves-server and jeeves-scripts-core test their sides against the same fixtures:

```ts
import { stdinEvent } from '@karmaniverous/jeeves-server-claude/contracts/fixtures';

for (const event of Object.values(stdinEvent.valid)) {
  // the drain files it
}
for (const event of Object.values(stdinEvent.invalid)) {
  // the drain refuses it (and exits 0)
}
```

## License

BSD-3-Clause
