---
title: User Guide
---

# Jeeves for Claude: user guide

Each Jeeves instance serves two Claude plugins: its own, `jeeves-<instance>` (the instance's MCP server, its hooks and the read-only `researcher`), and `jeeves-skills` (every Jeeves skill and the PR review hooks, the same from every instance). Install one `jeeves-<instance>` for each instance you use, and one `jeeves-skills` for all of them.

<!-- The sections below are filled in as the plugin's work lands; the numbers follow the plugin spec's list (§4.15). Install (1) and Teams (2) come with the distribution checks. -->

## Signing in

- **Claude Code:** run `/mcp` and sign in to the instance's server. In the desktop app, sign in with `/mcp`, then start a new session, which picks the sign-in up.
- **claude.ai** (chat, Cowork and cloud sessions): the upload brings a connector to the instance; sign in to it in claude.ai's connectors.
- **Both:** each is its own grant, so someone who uses Claude Code and claude.ai signs in twice.
- **A connector to the instance you added by hand** duplicates the plugin's: remove it, so that Claude sees the instance's tools once.

## Settings

The instance's plugin has three settings. Claude Code asks for them when you enable the plugin, and `/plugin` changes them. A setting you leave unset takes its default.

| Setting | Default | Cloud variable | What it does |
| --- | --- | --- | --- |
| `mcp_key` | none | none: a network secret | Your MCP key from the instance's dashboard. It signs the transcripts you share, and is needed only with `share_transcripts`. Claude Code keeps it in its credential store. |
| `share_transcripts` | off | `JEEVES_SHARE_TRANSCRIPTS` | Send your session logs to the instance. |
| `transcript_projects` | none | `JEEVES_TRANSCRIPT_PROJECTS` | The project folders (absolute paths, or globs with `*` and `**`) whose sessions may be sent. With none listed, nothing is sent. |

- **Locally,** the hooks read each setting, and where a setting is unset, its cloud variable (the table's third column) from your environment. The key comes from the setting alone. A `transcript_projects` value that isn't a JSON list reads as a comma-separated list.
- **In a cloud session,** the hooks read only the cloud environment's variables, set in the environment's settings: a claude.ai upload carries no plugin settings. `JEEVES_SHARE_TRANSCRIPTS` is on when it is `true` (or `1`, `yes`, `on`), and `JEEVES_TRANSCRIPT_PROJECTS` is a comma-separated list, so a folder whose path holds a comma can't be listed. The key is never a variable there: add it as a network secret for the instance's host, sent in the header `X-Jeeves-Event-Key`, so that the environment's proxy adds it and it never enters the container. Set them on each environment your sessions use, the Default included, or that environment's sessions send nothing.
- **A shared cloud environment's** variables and network secret apply to every member's sessions. With sharing on there, each member's sessions in the listed folders are sent, each filed under its own member.

## What the hooks do

The instance's plugin runs its hooks on Node 24.14.0 or later; on an older Node it says so once, at the session's start, and the hooks stay off. Cloud sessions start on Node 22; the setup script `jeeves-cloud-setup` drafts gives them Node 24. The hooks send their requests through `HTTPS_PROXY` when it is set.

- **At a session's start** (and again after compaction or a resume), they tell Claude what the instance's corpus holds, to search it first, and the session's thread id for `jeeves-record`. At the start only, they check the instance's `/status`: Claude learns when its server is outside the range the plugin supports, and tells you when it serves a different version of the plugin.
- **Subagents** get the same note about the corpus.
- **A link to the instance** in your prompt is given to Claude as its browse path and the tool that reads it.
- **Before a search** of files or the web, Claude is reminded to search the corpus first, at most three times for each kind, until it searches the corpus after a reminder of that kind.
- **A delete, move or rename** on the instance asks you first, naming the path. A preview (a dry run) doesn't.
- **The instance's pages** are read through its tools: fetching them with WebFetch, `curl`, `wget` or PowerShell's web commands is refused. A download or upload link the instance gives out still works.
- **The `researcher`** may use only the instance's read tools.
- **Transcripts,** when you share them, are sent after each turn, before compaction and at the session's end (below).

### PR review hooks

`jeeves-skills` holds Claude to the PR review skill, `jeeves-pull-requests`. These hooks need no instance, make no network calls, and work the same whichever instances you use.

- **When Claude opens a pull request,** it is told to run the skill on it before marking it ready, once for each pull request. A pull request it opened ready goes back to draft first.
- **Marking a pull request ready** (`gh pr ready`, the API's ready-for-review, or a GitHub MCP update to `draft: false`) is refused until the skill has run in the session (through the Skill tool, or typed as `/jeeves-skills:jeeves-pull-requests`) since the session's last push. So a fix pushed after a review needs one more run. A new session starts with no run, and a push made outside the session isn't seen.
- You can always mark a pull request ready yourself on GitHub.
- **`JEEVES_PR_REVIEW_SKILL`** names the skill to enforce, by its name with or without its plugin (`my-review`, or `my-plugin:my-review`). Set it in your environment, in `settings.json`'s `env`, or on a cloud environment. Set it empty to turn these hooks off.

## Transcripts

With `share_transcripts` on, the hooks send the logs of sessions whose working directory is in `transcript_projects` (the folder itself, or a folder inside it) to the instance, which files each message of the conversation in its corpus under you. Whether a session is sent is decided when it starts, and kept.

- **What is sent:** the session's log and each subagent's own log, from the last line the instance acknowledged: your messages, Claude's replies and reasoning, tool calls and their results, attached files, and what hooks and the harness added. Claude Code's internal agents and its bookkeeping are not filed, and the instance masks values that look like secrets (keys, tokens, `Authorization` headers, `.env`-style assignments) before filing. A transcript copies the text of every document the session read.
- **When:** after each of Claude's turns and before compaction, in the background, so Claude never waits; and at the session's end, in the foreground, within Claude Code's budget for `SessionEnd` hooks (1.5 seconds). For more time, set `CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS` (in milliseconds) in your environment. What a session ending too soon, a crash or a headless run (`claude -p`) left unsent goes at the start of a later session on the same machine, as long as Claude Code still has the log (its `cleanupPeriodDays` setting).
- **Who can read them:** whoever the instance's scopes let read the folder your transcripts are filed in. Ask its operator.
- **Two instances:** each instance's plugin has its own `transcript_projects`. List each project under the instance it belongs to, so that its sessions go there and not to the other.
- **A cloud session** sends only when the environment's `JEEVES_SHARE_TRANSCRIPTS` is on and the network secret is set (below). A self-hosted environment has no network secrets, so it sends none.
- **When sending fails** (the instance down, a key that changed), nothing is lost while the log is kept: it goes once sending works. After three failed sends, Claude tells you at the start of a session, once.

## Keys

Your MCP key signs the transcripts you send. Signing out everywhere on the instance's dashboard rotates it, and so may the operator. After a rotation, copy the new key from the dashboard into `mcp_key` (`/plugin`, then the instance's plugin), or, in a cloud environment, into the network secret for the instance's host (header `X-Jeeves-Event-Key`). Until then, sends fail and Claude tells you so.

## Updates

An installed plugin is a copy. Its version is the package's version with a hash of what the instance serves, so any change on the instance (a new plugin release, a new description, new skills) is a new version. At the start of a session, the instance's plugin compares its version with the one the instance serves and says how to update. `jeeves-status` does the same for `jeeves-skills`.

- **Claude Code:** turn on auto-update for the instance's marketplace (`/plugin`, then **Marketplaces**). For an organisation, set `autoUpdate: true` for the marketplace in managed settings. Auto-update runs after a random delay of up to ten minutes. `DISABLE_UPDATES`, `DISABLE_AUTOUPDATER` and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` each stop it, silently.
- **claude.ai:** download the new zip from the instance's dashboard and upload it as an update to the existing plugin, not as a new one. The plugin keeps its connector, the connector's name and its sign-in.
- **A cloud environment's setup script:** update the claude.ai upload and the setup script together, so the two copies stay at one version.
- **Mid-session:** after an update installed during a session, the hooks run the old copy until you run `/reload-plugins` or start a new session.

## Removing

- **Uninstalling** the instance's plugin leaves its state folder, `~/.claude/jeeves/<plugin name>/`, so a reinstall still sends what earlier sessions left unsent. Delete the folder to drop it.
- **Removing a claude.ai upload** leaves the connector it brought. Remove the connector separately, in claude.ai's connectors.
- **Each cloud environment you set up** keeps its variables (`JEEVES_SHARE_TRANSCRIPTS`, `JEEVES_TRANSCRIPT_PROJECTS`) and its network secret after the plugin is gone. Remove them in the environment's settings. When the owner of a shared environment leaves, the operator replaces its network secret, which is that owner's key.

## Surfaces

|  | Claude Code (terminal, IDE, desktop) | Claude Code cloud sessions | Cowork | Chat |
| --- | --- | --- | --- | --- |
| The instance's MCP | The plugin's own server, signed in with `/mcp` | The connector the claude.ai upload brings | The connector | The connector |
| `jeeves-skills` | Yes | Yes | Yes | Yes |
| The `researcher` | Yes | Yes | Yes | No: chat runs no agents |
| Hooks | Yes | Yes | Not verified | No: chat runs no hooks |
| Transcripts | When you turn sharing on | When the environment turns sharing on | Not verified | No |

- **Chat** gets the skills and the instance's MCP, as a connector. It runs no hooks and no agents, so nothing of a chat reaches the corpus except a record you ask for (`jeeves-record`).
- **Cloud sessions** get the hooks, the `researcher` and the skills from the environment's setup script, which installs the plugins and gives the hooks Node 24.14.0 or later: ask Claude to run `jeeves-cloud-setup`. A claude.ai project's main thread runs on your Default environment, and a project's environment setting applies only to the threads the project starts, so set up the Default as well as each project's environment.
- **Cowork** loads the plugin from the claude.ai upload, hooks included, but nothing there has been verified.

## Limits and changes

- **A headless run** (`claude -p`) can't delete, move or rename on the instance: those ask you first, and a headless run has no one to ask.
- **In a cloud session** with the network secret set, the environment's proxy adds the key to every request to the instance, so any code that runs in the session can post as the environment's owner.
- **Renaming the instance** (`branding.name`) changes only what people read. The plugin's name, its tool names and any permission rules written for them come from the instance's host, so they stay. A new domain is a new plugin: uninstall the old one and install the new.
